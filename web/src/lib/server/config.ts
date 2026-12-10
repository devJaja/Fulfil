/** Server configuration from the environment. Server-only: never import from a client component. */
import { createHmac } from "node:crypto";
import { getAddress, isAddress, isAddressEqual, type Address, type Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { ApiError } from "./http";

export function paystackSecret(): string {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key) throw new ApiError("Bank payouts aren’t set up yet (PAYSTACK_SECRET_KEY is missing).", 503, "not_configured");
  return key;
}

/**
 * The treasury's signing key, for sending USDC on naira top-ups. Server-only: it is
 * read from TREASURY_PRIVATE_KEY and never leaves this process.
 */
export function treasuryAccount(): PrivateKeyAccount {
  const raw = process.env.TREASURY_PRIVATE_KEY?.trim();
  if (!raw) throw new ApiError("Naira top-ups aren’t set up yet (TREASURY_PRIVATE_KEY is missing).", 503, "not_configured");
  const hex = (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) throw new ApiError("TREASURY_PRIVATE_KEY isn’t a valid private key.", 503, "not_configured");
  const account = privateKeyToAccount(hex);
  const declared = process.env.TREASURY_ADDRESS?.trim();
  if (declared && (!isAddress(declared) || !isAddressEqual(declared, account.address))) {
    throw new ApiError("TREASURY_ADDRESS doesn’t match TREASURY_PRIVATE_KEY.", 503, "not_configured");
  }
  return account;
}

/** The wallet that receives USDC for naira payouts: TREASURY_ADDRESS, or the treasury key's address. */
export function treasuryAddress(): Address {
  const value = process.env.TREASURY_ADDRESS?.trim();
  if (value && isAddress(value)) return getAddress(value);
  if (process.env.TREASURY_PRIVATE_KEY?.trim()) return treasuryAccount().address;
  throw new ApiError("Bank payouts aren’t set up yet (TREASURY_ADDRESS is missing).", 503, "not_configured");
}

/** Key for signing quotes. QUOTE_SECRET if set, otherwise derived from the Paystack secret. */
export function quoteKey(): Buffer {
  const own = process.env.QUOTE_SECRET?.trim();
  if (own) return Buffer.from(own, "utf8");
  return createHmac("sha256", paystackSecret()).update("fulfil-quote-v1").digest();
}

export const isTestMode = () => paystackSecret().startsWith("sk_test_");
