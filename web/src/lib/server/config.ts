/** Server configuration from the environment. Server-only: never import from a client component. */
import { createHmac } from "node:crypto";
import { getAddress, isAddress, type Address } from "viem";
import { ApiError } from "./http";

export function paystackSecret(): string {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key) throw new ApiError("Bank payouts aren’t set up yet (PAYSTACK_SECRET_KEY is missing).", 503, "not_configured");
  return key;
}

/** The wallet that receives USDC for naira payouts. */
export function treasuryAddress(): Address {
  const value = process.env.TREASURY_ADDRESS?.trim();
  if (!value || !isAddress(value)) throw new ApiError("Bank payouts aren’t set up yet (TREASURY_ADDRESS is missing).", 503, "not_configured");
  return getAddress(value);
}

/** Key for signing quotes. QUOTE_SECRET if set, otherwise derived from the Paystack secret. */
export function quoteKey(): Buffer {
  const own = process.env.QUOTE_SECRET?.trim();
  if (own) return Buffer.from(own, "utf8");
  return createHmac("sha256", paystackSecret()).update("fulfil-quote-v1").digest();
}

export const isTestMode = () => paystackSecret().startsWith("sk_test_");
