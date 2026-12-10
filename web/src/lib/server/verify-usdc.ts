/**
 * Proves a payout was funded: the transaction is mined, succeeded, is a direct USDC
 * transfer of the quoted total to the treasury, and carries the commitment to the
 * bank account being paid. Server-only.
 */
import { createPublicClient, http, isAddressEqual, parseEventLogs, type Address, type Hex } from "viem";
import { aevum, AEVUM_RPC, ERC20_ABI, USDC } from "../chain";
import { payoutCalldata } from "../payout/math";
import { ApiError } from "./http";

const client = createPublicClient({ chain: aevum, transport: http(AEVUM_RPC, { timeout: 15_000 }) });

export interface FundedPayout {
  payer: Address;
  blockTime: number;
}

export async function verifyFunding({
  txHash,
  treasury,
  total,
  commitment,
  notAfter,
}: {
  txHash: Hex;
  treasury: Address;
  total: bigint;
  commitment: Hex;
  /** Latest acceptable block time, ms. */
  notAfter: number;
}): Promise<FundedPayout> {
  const receipt = await client.getTransactionReceipt({ hash: txHash }).catch(() => null);
  if (!receipt) throw new ApiError("The transfer isn’t confirmed yet. Trying again…", 409, "tx_pending");
  if (receipt.status !== "success") throw new ApiError("The USDC transfer failed on chain, so nothing was sent.", 422, "tx_failed");

  const tx = await client.getTransaction({ hash: txHash });
  if (!tx.to || !isAddressEqual(tx.to, USDC.address)) throw new ApiError("That transaction isn’t a USDC transfer.", 422, "tx_mismatch");
  if (tx.input.toLowerCase() !== payoutCalldata(treasury, total, commitment).toLowerCase()) {
    throw new ApiError("That transfer doesn’t match this payment.", 422, "tx_mismatch");
  }

  // belt and braces: the token really moved the funds
  const moved = parseEventLogs({ abi: ERC20_ABI, eventName: "Transfer", logs: receipt.logs }).some(
    (l) => isAddressEqual(l.address, USDC.address) && isAddressEqual(l.args.from, tx.from) && isAddressEqual(l.args.to, treasury) && l.args.value === total,
  );
  if (!moved) throw new ApiError("No matching USDC transfer was found.", 422, "tx_mismatch");

  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  const blockTime = Number(block.timestamp) * 1000;
  if (blockTime > notAfter) throw new ApiError("This transfer landed after its price expired. Contact support with the transaction hash.", 422, "quote_expired");

  return { payer: tx.from, blockTime };
}
