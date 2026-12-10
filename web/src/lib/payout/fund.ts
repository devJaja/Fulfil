"use client";

/**
 * Naira top-up in the browser: start a priced Paystack payment, open Paystack's popup,
 * then ask the server to credit the USDC (it checks the payment with Paystack itself).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import { useActivity, type ActivityItem } from "../local-store";
import { ApiRequestError, claimFunding, startFunding } from "./api";
import { type FundQuoteDTO, type FundStatusDTO } from "./math";
import type { Phase } from "./send";

/* ---------- Paystack popup ---------- */

interface PaystackPopup {
  resumeTransaction(
    accessCode: string,
    callbacks?: { onSuccess?: (t: { reference: string }) => void; onCancel?: () => void; onError?: (e: { message?: string }) => void },
  ): void;
}
declare global {
  interface Window {
    PaystackPop?: new () => PaystackPopup;
  }
}

let loading: Promise<new () => PaystackPopup> | null = null;

function loadPaystack() {
  if (window.PaystackPop) return Promise.resolve(window.PaystackPop);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://js.paystack.co/v2/inline.js";
    s.async = true;
    s.onload = () => (window.PaystackPop ? resolve(window.PaystackPop) : reject(new Error("Paystack didn’t load")));
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error("Paystack didn’t load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Opens the popup. Resolves with the reference once paid, or "cancelled". */
async function payInPopup(accessCode: string): Promise<{ reference: string } | "cancelled"> {
  const Popup = await loadPaystack();
  return new Promise((resolve, reject) => {
    new Popup().resumeTransaction(accessCode, {
      onSuccess: (t) => resolve({ reference: t.reference }),
      onCancel: () => resolve("cancelled"),
      onError: (e) => reject(new Error(e?.message || "Paystack couldn’t open the payment")),
    });
  });
}

/* ---------- credit ---------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Errors worth waiting out: the payment is fine, the credit just can't happen this second. */
const RETRYABLE = new Set(["treasury_busy", "treasury_low", "rpc_unreachable", "store_unreachable", "store_error", "paystack_unreachable"]);
const retryable = (e: unknown) => e instanceof ApiRequestError && (e.status === 0 || e.status >= 500 || RETRYABLE.has(e.code ?? ""));

export function fundActivity(s: FundStatusDTO, base?: Partial<ActivityItem>): ActivityItem {
  const fee = s.fee && s.rate ? ((BigInt(s.fee) * BigInt(1_000_000)) / BigInt(s.rate)).toString() : base?.fee;
  return {
    id: s.reference,
    kind: "fund",
    createdAt: base?.createdAt ?? Date.now(),
    status: s.state === "sent" ? "success" : s.state === "failed" ? "failed" : "processing",
    usdc: s.usdc ?? base?.usdc ?? "0",
    kobo: s.kobo ?? base?.kobo,
    rate: s.rate ?? base?.rate,
    fee,
    feeKobo: s.fee ?? base?.feeKobo,
    txHash: s.txHash ?? base?.txHash,
    reference: s.reference,
    to: "Naira top-up",
    toDetail: "Paystack",
    error: s.state === "failed" ? (s.message ?? "Payment failed") : undefined,
  };
}

export type TopUpView = "form" | "busy" | "done" | "pending" | "error";

/**
 * Drives the top-up. `resumeRef` picks up a payment made on Paystack's own page
 * (when the popup couldn't open) or before a reload.
 */
export function useTopUp(resumeRef: string | null) {
  const { address } = useAccount();
  const { activity, upsert } = useActivity(address);
  const [phase, setPhase] = useState<Phase>(resumeRef ? "chain" : "idle");
  const [failedAt, setFailedAt] = useState<Phase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quote, setQuote] = useState<FundQuoteDTO | null>(null);
  const [status, setStatus] = useState<FundStatusDTO | null>(null);
  const [reference, setReference] = useState<string | null>(resumeRef);
  const [paid, setPaid] = useState(false);
  const activityRef = useRef(activity);
  useEffect(() => {
    activityRef.current = activity;
  }, [activity]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const fail = useCallback((at: Phase, message: string) => {
    setFailedAt(at);
    setError(message);
    setPhase("error");
  }, []);

  /** Polls the server until the USDC is confirmed (about 2 minutes, then hands over to background sync). */
  const credit = useCallback(
    async (ref: string, base?: Partial<ActivityItem>) => {
      const deadline = Date.now() + 120_000;
      let last: FundStatusDTO | null = null;
      let step: Phase = "chain";
      while (alive.current && Date.now() < deadline) {
        try {
          last = await claimFunding(ref);
          setStatus(last);
          setNotice(null);
          if (last.state !== "unpaid") {
            setPaid(true);
            const prev = activityRef.current.find((a) => a.id === ref);
            upsert(fundActivity(last, { ...base, ...prev }));
          }
          if (last.state === "sent") return setPhase("done");
          if (last.state === "failed") return fail("chain", last.message ?? "The payment didn’t go through.");
          if (last.state === "sending" && step !== "bank") setPhase((step = "bank"));
        } catch (e) {
          if (!retryable(e)) return fail(step, e instanceof Error ? e.message : "Something went wrong");
          setNotice(e instanceof Error ? e.message : null);
        }
        await sleep(3_000);
      }
      if (!alive.current) return;
      // paid, USDC still on its way: the activity list keeps checking in the background
      if (last && last.state !== "unpaid") return setPhase("done");
      fail("chain", "We haven’t seen this payment yet. If you paid, it will show up shortly.");
    },
    [fail, upsert],
  );

  // resume a payment made on Paystack's page (or before a reload)
  const resumed = useRef(false);
  useEffect(() => {
    if (!resumeRef || resumed.current) return;
    resumed.current = true;
    void credit(resumeRef);
  }, [resumeRef, credit]);

  const start = useCallback(
    async ({ kobo, email }: { kobo: bigint; email: string }) => {
      if (!address) return;
      setError(null);
      setNotice(null);
      setFailedAt(null);
      setStatus(null);
      setPaid(false);
      setPhase("sign");
      let checkout: Awaited<ReturnType<typeof startFunding>>;
      try {
        checkout = await startFunding({ kobo, address, email });
      } catch (e) {
        return fail("sign", e instanceof Error ? e.message : "Couldn’t start the payment");
      }
      setQuote(checkout.quote);
      setReference(checkout.reference);

      let result: Awaited<ReturnType<typeof payInPopup>>;
      try {
        result = await payInPopup(checkout.accessCode);
      } catch {
        // popup blocked or script unavailable: Paystack's own page, which returns to /app/fund
        window.location.assign(checkout.authorizationUrl);
        return;
      }
      if (result === "cancelled") {
        setPhase("idle");
        setNotice("Payment cancelled");
        return;
      }
      const q = checkout.quote;
      setPhase("chain");
      await credit(checkout.reference, { createdAt: Date.now(), kobo: q.kobo, usdc: q.usdc, rate: q.rate, feeKobo: q.fee });
    },
    [address, credit, fail],
  );

  const retry = useCallback(() => {
    setError(null);
    setFailedAt(null);
    if (reference && (paid || failedAt !== "sign")) {
      setPhase("chain");
      void credit(reference);
    } else setPhase("idle");
  }, [reference, paid, failedAt, credit]);

  const reset = useCallback(() => {
    setPhase("idle");
    setError(null);
    setNotice(null);
    setFailedAt(null);
    setStatus(null);
    setQuote(null);
    setReference(null);
    setPaid(false);
  }, []);

  return { phase, failedAt, error, notice, quote, status, reference, paid, start, retry, reset };
}
