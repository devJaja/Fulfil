/**
 * Naira payout pricing and the on-chain commitment. Shared by the browser and the
 * server so both compute exactly the same numbers and the same transfer calldata.
 */
import { concat, encodeFunctionData, encodePacked, keccak256, type Address, type Hex } from "viem";
import { ERC20_ABI } from "../chain";

/** App fee on every naira payout: 0.7%. */
export const APP_FEE_BPS = BigInt(70);
export const APP_FEE_LABEL = "0.7%";
const BPS = BigInt(10_000);
const USDC_UNIT = BigInt(1_000_000);
const ceilDiv = (a: bigint, b: bigint) => (a + b - BigInt(1)) / b;

/** ₦100 to ₦5,000,000 per payout, in kobo. */
export const MIN_PAYOUT_KOBO = BigInt(10_000);
export const MAX_PAYOUT_KOBO = BigInt(500_000_000);

/** How long a quote can be signed for, and how late its transfer may still land on chain. */
export const QUOTE_TTL_MS = 90_000;
export const QUOTE_GRACE_MS = 30 * 60_000;

export interface NairaPrice {
  /** USDC (6 dp) that converts to the naira amount at `rate`. */
  principal: bigint;
  /** App fee, USDC (6 dp). */
  fee: bigint;
  /** What leaves the wallet: principal + fee. */
  total: bigint;
}

/**
 * `kobo` the recipient gets, `rate` in kobo per 1 USDC. USDC is rounded up so the
 * treasury always receives at least the naira it pays out.
 */
export function priceNaira(kobo: bigint, rate: bigint): NairaPrice {
  if (rate <= BigInt(0)) throw new Error("Rate must be positive");
  const principal = ceilDiv(kobo * USDC_UNIT, rate);
  const fee = ceilDiv(principal * APP_FEE_BPS, BPS);
  return { principal, fee, total: principal + fee };
}

/** USDC (6 dp) → kobo at `rate`, rounded down. For "≈ ₦" previews. */
export const usdcToKobo = (usdc: bigint, rate: bigint) => (usdc * rate) / USDC_UNIT;

/** Binds a signed quote to one bank account. Appended to the USDC transfer calldata. */
export const payoutCommitment = (token: string, bankCode: string, accountNumber: string): Hex =>
  keccak256(encodePacked(["string", "string", "string"], [token, bankCode, accountNumber]));

/** Exact calldata of the treasury transfer: transfer(treasury, total) ‖ commitment. */
export const payoutCalldata = (treasury: Address, total: bigint, commitment: Hex): Hex =>
  concat([encodeFunctionData({ abi: ERC20_ABI, functionName: "transfer", args: [treasury, total] }), commitment]);

/** Paystack transfer reference for a funding transaction: one tx, one payout, ever. */
export const payoutReference = (txHash: Hex) => `fulfil_${txHash.slice(2, 42).toLowerCase()}`;
export const REFERENCE_RE = /^fulfil_[0-9a-f]{40}$/;

/** What the quote endpoint returns (bigints as decimal strings). */
export interface QuoteDTO {
  kobo: string;
  rate: string;
  principal: string;
  fee: string;
  total: string;
  treasury: Address;
  expiresAt: number;
}
