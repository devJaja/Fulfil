/**
 * Paystack (Nigeria) client for bank payouts: bank list, account-name lookup,
 * transfer recipients and transfers. Server-only: it uses the secret key.
 */
import { cacheLife } from "next/cache";
import { paystackSecret } from "./config";
import { ApiError } from "./http";

const BASE = "https://api.paystack.co";

interface Envelope<T> {
  status: boolean;
  message: string;
  data: T;
  meta?: { next?: string | null };
}

/** Paystack's own message, so the user sees why (e.g. "Could not resolve account name"). */
async function call<T>(path: string, { method = "GET", body, auth = true }: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<Envelope<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (auth) headers.Authorization = `Bearer ${paystackSecret()}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError("Couldn’t reach Paystack. Please try again.", 502, "paystack_unreachable");
  }
  const payload = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!res.ok || !payload?.status) {
    const message = payload?.message || `Paystack returned ${res.status}`;
    const status = res.status === 401 ? 503 : res.status >= 500 ? 502 : res.status === 404 ? 404 : 400;
    throw new ApiError(message, status, res.status === 401 ? "paystack_auth" : "paystack");
  }
  return payload;
}

/* ---------- banks ---------- */

export interface Bank {
  code: string;
  name: string;
  slug: string;
}

interface RawBank {
  name: string;
  slug: string;
  code: string;
  active: boolean;
  is_deleted: boolean | null;
  supports_transfer?: boolean;
  type: string;
}

/** Every Nigerian bank Paystack can transfer to, A–Z. Cached for a day. */
export async function listBanks(): Promise<Bank[]> {
  "use cache";
  cacheLife("days");

  const out = new Map<string, Bank>();
  let next: string | null | undefined = null;
  let pages = 0;
  do {
    const q = new URLSearchParams({ country: "nigeria", currency: "NGN", perPage: "100", use_cursor: "true" });
    if (next) q.set("next", next);
    // the bank list is public; the secret key isn't needed (or required to be set) for it
    const page: Envelope<RawBank[]> = await call<RawBank[]>(`/bank?${q}`, { auth: false });
    for (const b of page.data) {
      if (!b.active || b.is_deleted || b.supports_transfer === false || b.type !== "nuban") continue;
      if (!out.has(b.code)) out.set(b.code, { code: b.code, name: b.name.trim(), slug: b.slug });
    }
    next = page.meta?.next;
  } while (next && ++pages < 20);

  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/* ---------- account name ---------- */

const resolved = new Map<string, { name: string; at: number }>();
const RESOLVE_TTL_MS = 30 * 60_000;

/** The registered name on a NUBAN account. Successful lookups are reused for 30 minutes. */
export async function resolveAccount(accountNumber: string, bankCode: string): Promise<string> {
  const key = `${bankCode}:${accountNumber}`;
  const hit = resolved.get(key);
  if (hit && Date.now() - hit.at < RESOLVE_TTL_MS) return hit.name;

  try {
    const q = new URLSearchParams({ account_number: accountNumber, bank_code: bankCode });
    const { data } = await call<{ account_name: string; account_number: string }>(`/bank/resolve?${q}`);
    const name = data.account_name?.trim();
    if (!name) throw new ApiError("We couldn’t find this account.", 404, "account_not_found");
    if (resolved.size > 2_000) resolved.clear();
    resolved.set(key, { name, at: Date.now() });
    return name;
  } catch (e) {
    if (e instanceof ApiError && (e.code === "paystack" || e.status === 404)) {
      throw new ApiError(friendlyResolveError(e.message), 422, "account_not_found");
    }
    throw e;
  }
}

function friendlyResolveError(message: string) {
  if (/test mode|daily limit|limit/i.test(message)) return `Paystack: ${message}`;
  return "We couldn’t find this account. Check the bank and the number.";
}

/* ---------- transfers ---------- */

export type TransferStatus = "pending" | "success" | "failed" | "reversed" | "otp" | "abandoned" | "blocked" | "rejected" | "received" | "queued";

export interface Transfer {
  reference: string;
  status: TransferStatus;
  transferCode: string;
  amount: number;
  reason?: string;
}

interface RawTransfer {
  reference: string;
  status: TransferStatus;
  transfer_code: string;
  amount: number;
  reason?: string;
}

const toTransfer = (t: RawTransfer): Transfer => ({
  reference: t.reference,
  status: t.status,
  transferCode: t.transfer_code,
  amount: t.amount,
  reason: t.reason,
});

export async function createRecipient(input: { name: string; accountNumber: string; bankCode: string }): Promise<string> {
  const { data } = await call<{ recipient_code: string }>("/transferrecipient", {
    method: "POST",
    body: { type: "nuban", name: input.name, account_number: input.accountNumber, bank_code: input.bankCode, currency: "NGN" },
  });
  return data.recipient_code;
}

export async function initiateTransfer(input: { kobo: bigint; recipient: string; reference: string; reason: string }): Promise<Transfer> {
  const { data } = await call<RawTransfer>("/transfer", {
    method: "POST",
    body: {
      source: "balance",
      currency: "NGN",
      amount: Number(input.kobo),
      recipient: input.recipient,
      reference: input.reference,
      reason: input.reason,
    },
  });
  return toTransfer(data);
}

/** null when Paystack has no transfer with this reference. */
export async function findTransfer(reference: string): Promise<Transfer | null> {
  try {
    const { data } = await call<RawTransfer>(`/transfer/verify/${encodeURIComponent(reference)}`);
    return toTransfer(data);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || /not found/i.test(e.message))) return null;
    throw e;
  }
}

/* ---------- collections (top-ups) ---------- */

export interface Checkout {
  authorization_url: string;
  access_code: string;
  reference: string;
}

/** Starts a Paystack payment. `metadata` is stored by Paystack and returned on verify. */
export async function initializeTransaction(input: { email: string; kobo: bigint; reference: string; callbackUrl: string; metadata: Record<string, unknown> }): Promise<Checkout> {
  const res = await call<Checkout>("/transaction/initialize", {
    method: "POST",
    body: {
      email: input.email,
      amount: input.kobo.toString(),
      currency: "NGN",
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: JSON.stringify(input.metadata),
    },
  });
  return res.data;
}

export interface PaidTransaction {
  reference: string;
  /** success | failed | abandoned | ongoing | pending | processing | queued | reversed */
  status: string;
  /** Kobo actually charged (may include charges passed to the customer). */
  amount: number;
  /** Kobo asked for, when Paystack reports it. */
  requested_amount?: number;
  currency: string;
  paid_at: string | null;
  metadata: unknown;
}

/** null when Paystack has no transaction with this reference. */
export async function verifyTransaction(reference: string): Promise<PaidTransaction | null> {
  try {
    return (await call<PaidTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`)).data;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || /not found/i.test(e.message))) return null;
    throw e;
  }
}
