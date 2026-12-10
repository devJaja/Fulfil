"use client";

import { useQuery } from "@tanstack/react-query";
import type { Hex } from "viem";
import type { FundQuoteDTO, FundStatusDTO, QuoteDTO } from "./math";

/** Browser side of the payout API (app/api/*). */

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  } catch {
    throw new ApiRequestError("You seem to be offline. Check your connection.", 0);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiRequestError(body?.error ?? `Request failed (${res.status})`, res.status, body?.code);
  return body as T;
}

export interface Bank {
  code: string;
  name: string;
  slug: string;
}

export interface RateInfo {
  /** Kobo per 1 USDC. */
  rate: bigint;
  source: string;
  updatedAt: number;
  feeBps: number;
}

export type PayoutStatus = "pending" | "success" | "failed" | "reversed" | "otp" | "abandoned" | "blocked" | "rejected" | "received" | "queued";

export interface PayoutResult {
  reference: string;
  status: PayoutStatus;
  accountName: string;
  kobo: string;
}

export const getBanks = () => api<{ banks: Bank[] }>("/api/banks").then((r) => r.banks);

export const resolveAccount = (bankCode: string, accountNumber: string) =>
  api<{ accountName: string }>(`/api/banks/resolve?${new URLSearchParams({ bank_code: bankCode, account_number: accountNumber })}`).then((r) => r.accountName);

export const getRate = () =>
  api<{ rate: string; source: string; updatedAt: number; feeBps: number }>("/api/rate").then((r) => ({ ...r, rate: BigInt(r.rate) }) as RateInfo);

export interface RatePoint {
  t: number;
  ngn: number;
}

export const getRateHistory = () => api<{ points: RatePoint[] }>("/api/rate/history").then((r) => r.points);

export const startFunding = (body: { kobo: bigint; address: string; email: string }) =>
  api<{ reference: string; accessCode: string; authorizationUrl: string; quote: FundQuoteDTO }>("/api/fund", {
    method: "POST",
    body: JSON.stringify({ ...body, kobo: body.kobo.toString() }),
  });

export const claimFunding = (reference: string) => api<FundStatusDTO>(`/api/fund/${encodeURIComponent(reference)}`, { method: "POST" });

export const createQuote = (kobo: bigint) => api<{ token: string; quote: QuoteDTO }>("/api/quote", { method: "POST", body: JSON.stringify({ kobo: kobo.toString() }) });

export const submitPayout = (body: { token: string; txHash: Hex; bankCode: string; accountNumber: string }) =>
  api<PayoutResult>("/api/payouts", { method: "POST", body: JSON.stringify(body) });

export const getPayout = (reference: string) => api<{ reference: string; status: PayoutStatus }>(`/api/payouts/${reference}`);

/* ---------- hooks ---------- */

export function useBanks() {
  return useQuery({ queryKey: ["banks"], queryFn: getBanks, staleTime: 6 * 60 * 60_000, gcTime: 24 * 60 * 60_000, retry: 2 });
}

/** Paystack name enquiry. Runs once a bank and a 10-digit number are both set. */
export function useAccountName(bankCode: string, accountNumber: string) {
  const ready = !!bankCode && /^\d{10}$/.test(accountNumber);
  const q = useQuery({
    queryKey: ["resolve", bankCode, accountNumber],
    queryFn: () => resolveAccount(bankCode, accountNumber),
    enabled: ready,
    staleTime: 30 * 60_000,
    retry: (n, e) => n < 1 && !(e instanceof ApiRequestError && e.status < 500),
  });
  return {
    ready,
    loading: ready && q.isFetching,
    name: ready ? (q.data ?? null) : null,
    error: ready && q.isError ? (q.error as Error).message : null,
    retry: () => void q.refetch(),
  };
}

export function useRate() {
  return useQuery({ queryKey: ["rate"], queryFn: getRate, refetchInterval: 60_000, staleTime: 30_000 });
}

/** Daily naira per USDC, last 90 days. */
export function useRateHistory() {
  return useQuery({ queryKey: ["rate-history"], queryFn: getRateHistory, staleTime: 30 * 60_000, retry: 1 });
}

/** True once a status won't change any more. */
export const isFinalStatus = (s: PayoutStatus) => ["success", "failed", "reversed", "abandoned", "blocked", "rejected"].includes(s);
export const isFailedStatus = (s: PayoutStatus) => ["failed", "reversed", "abandoned", "blocked", "rejected"].includes(s);
