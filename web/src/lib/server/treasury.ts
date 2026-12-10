/**
 * Sends USDC from the treasury wallet (top-ups). Server-only.
 *
 * Transactions are signed here and stored before they are broadcast, so a crash or
 * timeout can never lead to a second, different transfer for the same payment: a
 * retry re-sends the very same signed transaction (same hash).
 */
import { createPublicClient, http, keccak256, type Address, type Hex } from "viem";
import { aevum, AEVUM_RPC, ERC20_ABI, USDC } from "../chain";
import { fundCalldata } from "../payout/math";
import { treasuryAccount } from "./config";
import { ApiError } from "./http";
import { store } from "./store";

export const chain = createPublicClient({ chain: aevum, transport: http(AEVUM_RPC, { timeout: 15_000 }) });

/** Keep enough native gas for a few transfers. */
const MIN_GAS = BigInt(10) ** BigInt(15);

export async function treasuryBalances(address: Address) {
  const [usdc, gas] = await Promise.all([
    chain.readContract({ address: USDC.address, abi: ERC20_ABI, functionName: "balanceOf", args: [address] }),
    chain.getBalance({ address }),
  ]);
  return { usdc, gas };
}

/** Refuses up front (before anyone pays) when the treasury can't cover a top-up. */
export async function assertTreasuryCanPay(usdc: bigint) {
  const { address } = treasuryAccount();
  const bal = await treasuryBalances(address).catch(() => {
    throw new ApiError("Couldn’t reach the network. Please try again.", 502, "rpc_unreachable");
  });
  if (bal.usdc < usdc || bal.gas < MIN_GAS) {
    console.warn("[treasury] low", { usdc: bal.usdc.toString(), gas: bal.gas.toString(), need: usdc.toString() });
    throw new ApiError("Top-ups are paused for a moment. Please try a smaller amount or come back later.", 503, "treasury_low");
  }
}

export interface SignedTransfer {
  hash: Hex;
  raw: Hex;
  nonce: number;
}

/* One signer at a time, so each transfer gets the next nonce. */
let local: Promise<unknown> = Promise.resolve();
const LOCK = "treasury:lock";

async function withTreasuryLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = async () => {
    const id = crypto.randomUUID();
    const deadline = Date.now() + 15_000;
    while (!(await store().claim(LOCK, id, 30))) {
      if (Date.now() > deadline) throw new ApiError("The treasury is busy. Trying again shortly.", 503, "treasury_busy");
      await new Promise((r) => setTimeout(r, 400));
    }
    try {
      return await fn();
    } finally {
      await store().delIf(LOCK, id);
    }
  };
  const next = local.then(run, run);
  local = next.catch(() => undefined);
  return next;
}

/**
 * Signs a USDC transfer to `to`, hands it to `persist` (which must store it durably),
 * then broadcasts it. Returns the transaction hash.
 */
export async function sendFromTreasury({ to, usdc, reference, persist }: { to: Address; usdc: bigint; reference: string; persist: (tx: SignedTransfer) => Promise<void> }): Promise<Hex> {
  const account = treasuryAccount();
  await assertTreasuryCanPay(usdc);
  return withTreasuryLock(async () => {
    const data = fundCalldata(to, usdc, reference);
    const [nonce, gasPrice, gas] = await Promise.all([
      chain.getTransactionCount({ address: account.address, blockTag: "pending" }),
      chain.getGasPrice(),
      chain.estimateGas({ account: account.address, to: USDC.address, data }),
    ]);
    const raw = await account.signTransaction({ type: "legacy", chainId: aevum.id, nonce, gasPrice, gas: (gas * BigInt(12)) / BigInt(10), to: USDC.address, data, value: BigInt(0) });
    const signed = { hash: keccak256(raw), raw, nonce };
    await persist(signed);
    await broadcast(raw);
    return signed.hash;
  });
}

/** Sends a signed transaction; "already known" means it's already in flight, which is fine. */
export async function broadcast(raw: Hex) {
  try {
    await chain.sendRawTransaction({ serializedTransaction: raw });
  } catch (e) {
    const msg = e instanceof Error ? e.message.toLowerCase() : "";
    if (msg.includes("already known") || msg.includes("already imported") || msg.includes("known transaction")) return;
    throw e;
  }
}

export type OnChain = "confirmed" | "reverted" | "pending" | "dropped";

/**
 * Where a stored transfer stands. "dropped" means it can never land (its nonce was
 * used by another transaction), so it is safe to sign a new one.
 */
export async function transferState(hash: Hex, nonce: number): Promise<OnChain> {
  const receipt = await chain.getTransactionReceipt({ hash }).catch(() => null);
  if (receipt) return receipt.status === "success" ? "confirmed" : "reverted";
  const seen = await chain.getTransaction({ hash }).catch(() => null);
  if (seen) return "pending";
  const mined = await chain.getTransactionCount({ address: treasuryAccount().address, blockTag: "latest" });
  if (mined <= nonce) return "pending";
  // the nonce is used: by ours (mined since the first look) or by another transaction
  const late = await chain.getTransactionReceipt({ hash }).catch(() => null);
  if (late) return late.status === "success" ? "confirmed" : "reverted";
  return "dropped";
}
