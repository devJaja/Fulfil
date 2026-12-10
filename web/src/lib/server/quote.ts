/**
 * Signed, stateless quotes. The server prices a payout, signs the numbers with an HMAC,
 * and later accepts only a transfer that matches a quote it signed itself.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getAddress, isAddress, type Address } from "viem";
import { priceNaira, QUOTE_TTL_MS, type QuoteDTO } from "../payout/math";
import { quoteKey } from "./config";
import { ApiError } from "./http";

interface Payload {
  v: 1;
  kobo: string;
  rate: string;
  principal: string;
  fee: string;
  total: string;
  treasury: Address;
  exp: number;
  n: string;
}

export interface Quote {
  kobo: bigint;
  rate: bigint;
  principal: bigint;
  fee: bigint;
  total: bigint;
  treasury: Address;
  expiresAt: number;
}

const b64 = (buf: Buffer) => buf.toString("base64url");
const sign = (body: string) => createHmac("sha256", quoteKey()).update(body).digest();

export function issueQuote(kobo: bigint, rate: bigint, treasury: Address, now = Date.now()): { token: string; quote: QuoteDTO } {
  const { principal, fee, total } = priceNaira(kobo, rate);
  const payload: Payload = {
    v: 1,
    kobo: kobo.toString(),
    rate: rate.toString(),
    principal: principal.toString(),
    fee: fee.toString(),
    total: total.toString(),
    treasury,
    exp: now + QUOTE_TTL_MS,
    n: randomBytes(8).toString("hex"),
  };
  const body = b64(Buffer.from(JSON.stringify(payload)));
  return {
    token: `${body}.${b64(sign(body))}`,
    quote: { kobo: payload.kobo, rate: payload.rate, principal: payload.principal, fee: payload.fee, total: payload.total, treasury, expiresAt: payload.exp },
  };
}

/** Checks the signature and returns the quote. Expiry is checked by the caller (against block time). */
export function readQuote(token: string): Quote {
  const [body, mac] = token.split(".");
  if (!body || !mac) throw new ApiError("This price is invalid. Get a new one.", 400, "bad_quote");
  const expected = sign(body);
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new ApiError("This price is invalid. Get a new one.", 400, "bad_quote");
  }
  const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Payload;
  if (p.v !== 1 || !isAddress(p.treasury)) throw new ApiError("This price is invalid. Get a new one.", 400, "bad_quote");
  return {
    kobo: BigInt(p.kobo),
    rate: BigInt(p.rate),
    principal: BigInt(p.principal),
    fee: BigInt(p.fee),
    total: BigInt(p.total),
    treasury: getAddress(p.treasury),
    expiresAt: p.exp,
  };
}
