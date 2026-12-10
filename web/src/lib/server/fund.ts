/**
 * Naira top-ups: the user pays naira through Paystack, the treasury sends USDC.
 *
 *   start  → price at the live rate, sign the numbers (HMAC), open a Paystack payment
 *            with the signed price in its metadata.
 *   claim  → ask Paystack whether that payment succeeded (never trust the browser),
 *            check the signed price, then send USDC exactly once per payment.
 *
 * Exactly once: a per-payment record is claimed atomically, and the signed
 * transaction is stored before it is broadcast. Re-claims resend that same
 * transaction; a new one is signed only when the old one provably can't land.
 * Server-only.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getAddress, isAddress, type Address, type Hex } from "viem";
import {
  FUND_QUOTE_TTL_MS,
  FUND_REFERENCE_RE,
  MAX_FUND_KOBO,
  MIN_FUND_KOBO,
  priceFunding,
  type FundQuoteDTO,
  type FundStatusDTO,
} from "../payout/math";
import { isTestMode, paystackSecret, quoteKey, treasuryAccount } from "./config";
import { ApiError } from "./http";
import { initializeTransaction, verifyTransaction, type PaidTransaction } from "./paystack";
import { getRate } from "./rate";
import { requireDurableStore, store, type Store } from "./store";
import { assertTreasuryCanPay, broadcast, sendFromTreasury, transferState, type OnChain, type SignedTransfer } from "./treasury";

/* ---------- signed price ---------- */

interface FundQuote {
  ref: string;
  to: Address;
  kobo: bigint;
  fee: bigint;
  usdc: bigint;
  rate: bigint;
  exp: number;
}

const mac = (body: string) => createHmac("sha256", quoteKey()).update(`fund1.${body}`).digest();

export function signFundQuote(q: FundQuote): string {
  const body = Buffer.from(
    JSON.stringify({ v: 1, ref: q.ref, to: q.to, kobo: q.kobo.toString(), fee: q.fee.toString(), usdc: q.usdc.toString(), rate: q.rate.toString(), exp: q.exp }),
  ).toString("base64url");
  return `${body}.${mac(body).toString("base64url")}`;
}

export function readFundQuote(token: unknown): FundQuote {
  const bad = () => new ApiError("This payment wasn’t started by Fulfil.", 422, "bad_quote");
  if (typeof token !== "string") throw bad();
  const [body, sig] = token.split(".");
  if (!body || !sig) throw bad();
  const given = Buffer.from(sig, "base64url");
  const expected = mac(body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw bad();
  const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  if (p.v !== 1 || !isAddress(p.to) || !FUND_REFERENCE_RE.test(p.ref)) throw bad();
  return { ref: p.ref, to: getAddress(p.to), kobo: BigInt(p.kobo), fee: BigInt(p.fee), usdc: BigInt(p.usdc), rate: BigInt(p.rate), exp: Number(p.exp) };
}

/* ---------- start ---------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function startFunding({ kobo, to, email, origin }: { kobo: bigint; to: string; email: string; origin: string }) {
  if (kobo < MIN_FUND_KOBO) throw new ApiError("Minimum top-up is ₦500.", 400, "bad_amount");
  if (kobo > MAX_FUND_KOBO) throw new ApiError("Maximum top-up is ₦1,000,000.", 400, "bad_amount");
  if (!isAddress(to)) throw new ApiError("That wallet address isn’t valid.", 400, "bad_address");
  if (!EMAIL_RE.test(email)) throw new ApiError("Enter a valid email for your receipt.", 400, "bad_email");

  paystackSecret();
  treasuryAccount();
  requireDurableStore(!isTestMode());

  const { rate } = await getRate();
  const { fee, usdc } = priceFunding(kobo, rate);
  if (usdc <= BigInt(0)) throw new ApiError("That amount is too small.", 400, "bad_amount");
  await assertTreasuryCanPay(usdc);

  const ref = `fund_${randomBytes(12).toString("hex")}`;
  const quote: FundQuote = { ref, to: getAddress(to), kobo, fee, usdc, rate, exp: Date.now() + FUND_QUOTE_TTL_MS };
  const checkout = await initializeTransaction({
    email,
    kobo,
    reference: ref,
    callbackUrl: `${origin}/app/fund`,
    metadata: { fulfil: signFundQuote(quote), custom_fields: [{ display_name: "Wallet", variable_name: "wallet", value: quote.to }] },
  });

  const dto: FundQuoteDTO = { kobo: kobo.toString(), rate: rate.toString(), fee: fee.toString(), usdc: usdc.toString(), expiresAt: quote.exp };
  return { reference: ref, accessCode: checkout.access_code, authorizationUrl: checkout.authorization_url, quote: dto };
}

/* ---------- claim ---------- */

type Record =
  | { s: "claiming" }
  | { s: "sending" | "sent"; to: Address; kobo: string; fee: string; usdc: string; rate: string; hash: Hex; raw?: Hex; nonce?: number };

export interface FundDeps {
  store: Store;
  verify: (reference: string) => Promise<PaidTransaction | null>;
  send: (args: { to: Address; usdc: bigint; reference: string; persist: (tx: SignedTransfer) => Promise<void> }) => Promise<Hex>;
  state: (hash: Hex, nonce: number) => Promise<OnChain>;
  broadcast: (raw: Hex) => Promise<void>;
  rate: () => Promise<bigint>;
}

const liveDeps = (): FundDeps => ({
  store: store(),
  verify: verifyTransaction,
  send: sendFromTreasury,
  state: transferState,
  broadcast,
  rate: async () => (await getRate()).rate,
});

const parse = (raw: string | null): Record | null => {
  try {
    return raw ? (JSON.parse(raw) as Record) : null;
  } catch {
    return null;
  }
};

const toDto = (reference: string, r: Extract<Record, { hash: Hex }>, state: FundStatusDTO["state"]): FundStatusDTO => ({
  reference,
  state,
  kobo: r.kobo,
  fee: r.fee,
  usdc: r.usdc,
  rate: r.rate,
  to: r.to,
  txHash: r.hash,
});

const FAILED = ["failed", "abandoned", "reversed"];

function metadataToken(meta: unknown): unknown {
  let m = meta;
  if (typeof m === "string") {
    try {
      m = JSON.parse(m);
    } catch {
      return null;
    }
  }
  return m && typeof m === "object" ? (m as { fulfil?: unknown }).fulfil : null;
}

/** Idempotent: safe to call any number of times, from the browser and from the webhook. */
export async function claimFunding(reference: string, deps: FundDeps = liveDeps()): Promise<FundStatusDTO> {
  if (!FUND_REFERENCE_RE.test(reference)) throw new ApiError("Unknown payment reference.", 400, "bad_reference");
  const key = `fund:${reference}`;
  const db = deps.store;

  // 1. already handled?
  const raw = await db.get(key);
  const rec = parse(raw);
  if (rec?.s === "sent") return toDto(reference, rec, "sent");
  if (rec?.s === "claiming") return { reference, state: "sending" };
  if (rec?.s === "sending") {
    const st = await deps.state(rec.hash, rec.nonce ?? 0);
    if (st === "confirmed") {
      await db.set(key, JSON.stringify({ ...rec, s: "sent", raw: undefined, nonce: undefined }));
      return toDto(reference, rec, "sent");
    }
    if (st === "pending") {
      if (rec.raw) await deps.broadcast(rec.raw).catch((e) => console.warn("[fund] rebroadcast", reference, e instanceof Error ? e.message : e));
      return toDto(reference, rec, "sending");
    }
    // reverted or dropped: nothing reached the wallet, so a fresh transfer is safe,
    // but only for the one caller that removes this exact record
    if (!(await db.delIf(key, raw!))) return toDto(reference, rec, "sending");
  }

  // 2. did the payment really succeed? (Paystack is the source of truth)
  const tx = await deps.verify(reference);
  if (!tx) return { reference, state: "unpaid" };
  if (tx.status !== "success") {
    return { reference, state: FAILED.includes(tx.status) ? "failed" : "unpaid", message: FAILED.includes(tx.status) ? `Payment ${tx.status}.` : undefined };
  }
  const q = readFundQuote(metadataToken(tx.metadata));
  if (q.ref !== reference) throw new ApiError("This payment doesn’t match its price.", 422, "quote_mismatch");
  const paid = BigInt(tx.requested_amount ?? tx.amount);
  if (tx.currency !== "NGN" || paid < q.kobo) throw new ApiError("The amount paid doesn’t match.", 422, "amount_mismatch");

  // 3. the price shown is honoured if paid in time; after that, the lower of it and today's
  let { fee, usdc, rate } = q;
  const paidAt = Date.parse(tx.paid_at ?? "") || Date.now();
  if (paidAt > q.exp) {
    const now = await deps.rate();
    const fresh = priceFunding(q.kobo, now);
    if (fresh.usdc < usdc) ({ fee, usdc, rate } = { ...fresh, rate: now });
  }

  // 4. send once
  const base = { to: q.to, kobo: q.kobo.toString(), fee: fee.toString(), usdc: usdc.toString(), rate: rate.toString() };
  if (!(await db.claim(key, JSON.stringify({ s: "claiming" }), 120))) return { reference, state: "sending" };
  try {
    const hash = await deps.send({
      to: q.to,
      usdc,
      reference,
      persist: (t) => db.set(key, JSON.stringify({ s: "sending", ...base, hash: t.hash, raw: t.raw, nonce: t.nonce } satisfies Record)),
    });
    return { reference, state: "sending", ...base, txHash: hash };
  } catch (e) {
    const now = parse(await db.get(key));
    if (now?.s === "claiming") {
      // nothing was signed: let a later claim try again
      await db.del(key);
      throw e;
    }
    // signed and stored, but the broadcast hiccuped: the next claim re-sends the same transaction
    console.warn("[fund] broadcast", reference, e instanceof Error ? e.message : e);
    return now ? toDto(reference, now, "sending") : { reference, state: "sending" };
  }
}
