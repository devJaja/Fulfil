import { defineChain, getAddress, isAddress, type Address } from "viem";

export const AEVUM_RPC = process.env.NEXT_PUBLIC_RPC_URL ?? "https://rpc-test.qday.info";
export const AEVUM_EXPLORER = "https://explorer-test.qday.info";

/** QDay Aevum Testnet. HTTPS RPC only (no WebSocket endpoint). */
export const aevum = defineChain({
  id: 44005,
  name: "QDay Aevum Testnet",
  nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: [AEVUM_RPC] } },
  blockExplorers: { default: { name: "Aevum explorer", url: AEVUM_EXPLORER } },
  testnet: true,
});

/** Aevum only accepts legacy transactions; pass this as `type` on every write. */
export const TX_TYPE = "legacy" as const;

const publicAddress = (value: string | undefined): Address | null =>
  value && isAddress(value) ? getAddress(value) : null;

/**
 * Settlement asset for the USDC → NGN corridor.
 *
 * `NEXT_PUBLIC_USDC_ADDRESS` is required when `NEXT_PUBLIC_FULFIL_MODE=chain`.
 * The fallback address keeps the mock/demo balances working before deployment.
 */
export const USDC = {
  address: publicAddress(process.env.NEXT_PUBLIC_USDC_ADDRESS) ?? ("0x456569838f1d43009A91ebA4263147Afd7233483" as Address),
  symbol: process.env.NEXT_PUBLIC_USDC_SYMBOL ?? "USDC",
  decimals: 6,
  configured: publicAddress(process.env.NEXT_PUBLIC_USDC_ADDRESS) !== null,
} as const;

export const ESCROW_ADDRESS = publicAddress(process.env.NEXT_PUBLIC_ESCROW_ADDRESS);
export const ATTESTER_URL = process.env.NEXT_PUBLIC_ATTESTER_URL ?? "/api/attest";

export const REQUESTED_MODE = process.env.NEXT_PUBLIC_FULFIL_MODE === "chain" ? "chain" : "mock";

/** Chain mode is only real when both the token and the escrow are configured. */
export const FULFIL_MODE: "chain" | "mock" =
  REQUESTED_MODE === "chain" && ESCROW_ADDRESS && USDC.configured ? "chain" : "mock";

export const CHAIN_CONFIG_ERROR =
  REQUESTED_MODE === "chain" && FULFIL_MODE === "mock"
    ? "Set NEXT_PUBLIC_USDC_ADDRESS and NEXT_PUBLIC_ESCROW_ADDRESS to enable the on-chain flow."
    : null;

export const TQDAY_DECIMALS = 18;
/** Below this much tQDAY the dashboard warns that gas may run out (0.01 tQDAY). */
export const LOW_GAS_THRESHOLD = BigInt(10) ** BigInt(16);

export const ERC20_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "event",
    name: "Transfer",
    inputs: [
      { indexed: true, name: "from", type: "address" },
      { indexed: true, name: "to", type: "address" },
      { indexed: false, name: "value", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
  },
] as const;

/** Backwards-compatible alias for the old balance ABI import. */
export const ERC20_BALANCE_ABI = ERC20_ABI;

export const explorerTx = (hash: string) => `${AEVUM_EXPLORER}/tx/${hash}`;
export const explorerAddress = (address: string) => `${AEVUM_EXPLORER}/address/${address}`;
