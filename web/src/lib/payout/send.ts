"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import { getAccount, getWalletClient, switchChain, waitForTransactionReceipt } from "@wagmi/core";
import { isAddressEqual, parseEventLogs, type Address, type Hex } from "viem";
import { aevum, ERC20_ABI, TX_TYPE, USDC } from "../chain";
import { maskAccount, shortHex } from "../format";
import { describeError } from "../fulfil/errors";
import { useActivity, type ActivityItem, type ActivityStatus } from "../local-store";
import { wagmiConfig } from "../wagmi";
import { ApiRequestError, claimFunding, getPayout, isFailedStatus, isFinalStatus, submitPayout, type PayoutStatus } from "./api";
import { fundActivity } from "./fund";
import { payoutCommitment, payoutReference, type QuoteDTO } from "./math";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function walletOnAevum() {
  if (getAccount(wagmiConfig).chainId !== aevum.id) await switchChain(wagmiConfig, { chainId: aevum.id });
  return getWalletClient(wagmiConfig, { chainId: aevum.id });
}

const message = (e: unknown) => (e instanceof ApiRequestError ? e.message : describeError(e).detail);
const cancelled = (e: unknown) => !(e instanceof ApiRequestError) && describeError(e).title === "Request cancelled";

/* ================================================================
   Naira: USDC → treasury, then Paystack pays the bank
   ================================================================ */

export type Phase = "idle" | "sign" | "chain" | "bank" | "done" | "error";

export interface NairaOrder {
  token: string;
  quote: QuoteDTO;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

const activityStatus = (s: PayoutStatus): ActivityStatus => (s === "success" ? "success" : isFailedStatus(s) ? "failed" : "processing");

/** Asks the server to pay out a funded transfer. Retries while the server's node catches up. */
export async function requestPayout(body: { token: string; txHash: Hex; bankCode: string; accountNumber: string }) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await submitPayout(body);
    } catch (e) {
      const transient = e instanceof ApiRequestError && (e.code === "tx_pending" || e.status === 0 || e.status === 502);
      if (!transient || attempt >= 7) throw e;
      await sleep(2_000 + attempt * 1_000);
    }
  }
}

/** Polls Paystack (through our API) until the transfer settles or ~45 s pass. */
export async function settle(reference: string, status: PayoutStatus): Promise<PayoutStatus> {
  for (let i = 0; i < 15 && !isFinalStatus(status) && status !== "otp"; i++) {
    await sleep(3_000);
    status = (await getPayout(reference).catch(() => ({ status }))).status;
  }
  return status;
}

export function otpMessage() {
  return "Paystack is waiting for an OTP to release this transfer. Turn off OTP for transfers in the Paystack dashboard, then retry.";
}

export function useNairaPayout() {
  const { address } = useAccount();
  const { upsert, patch } = useActivity(address);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<Hex | null>(null);
  const [status, setStatus] = useState<PayoutStatus | null>(null);
  /** USDC already reached the treasury; only the bank leg failed, so it can be retried. */
  const [canRetry, setCanRetry] = useState(false);
  /** The step that failed, for the progress tracker. */
  const [failedAt, setFailedAt] = useState<Phase | null>(null);
  const order = useRef<NairaOrder | null>(null);

  /** Bank leg only. Safe to repeat: the server pays a transaction at most once. */
  const payout = useCallback(
    async (o: NairaOrder, hash: Hex) => {
      setPhase("bank");
      setError(null);
      setCanRetry(false);
      try {
        const res = await requestPayout({ token: o.token, txHash: hash, bankCode: o.bankCode, accountNumber: o.accountNumber });
        setStatus(res.status);
        const final = await settle(res.reference, res.status);
        setStatus(final);
        if (final === "otp") throw new Error(otpMessage());
        if (isFailedStatus(final)) throw new Error(`Paystack marked the transfer as ${final}.`);
        patch(hash, { status: activityStatus(final), error: undefined, to: res.accountName });
        setPhase("done");
      } catch (e) {
        const msg = message(e);
        patch(hash, { status: "failed", error: msg });
        setError(msg);
        setCanRetry(true);
        setFailedAt("bank");
        setPhase("error");
      }
    },
    [patch],
  );

  const run = useCallback(
    async (o: NairaOrder, { onFunded }: { onFunded?: () => void } = {}) => {
      order.current = o;
      setError(null);
      setStatus(null);
      setTxHash(null);
      setCanRetry(false);
      setPhase("sign");
      let hash: Hex;
      try {
        if (Date.now() > o.quote.expiresAt) throw new ApiRequestError("This price expired. Get a new one.", 400);
        const wc = await walletOnAevum();
        hash = await wc.writeContract({
          address: USDC.address,
          abi: ERC20_ABI,
          functionName: "transfer",
          args: [o.quote.treasury, BigInt(o.quote.total)],
          dataSuffix: payoutCommitment(o.token, o.bankCode, o.accountNumber),
          type: TX_TYPE,
          chain: aevum,
          account: wc.account,
        });
      } catch (e) {
        setError(cancelled(e) ? "You cancelled in your wallet. Nothing was sent." : message(e));
        setFailedAt("sign");
        setPhase("error");
        return;
      }

      setTxHash(hash);
      onFunded?.();
      upsert({
        id: hash,
        kind: "naira",
        createdAt: Date.now(),
        status: "processing",
        usdc: o.quote.total,
        fee: o.quote.fee,
        kobo: o.quote.kobo,
        rate: o.quote.rate,
        txHash: hash,
        reference: payoutReference(hash),
        to: o.accountName,
        toDetail: `${o.bankName} · ${maskAccount(o.accountNumber)}`,
        retry: { token: o.token, bankCode: o.bankCode, accountNumber: o.accountNumber },
      });

      setPhase("chain");
      try {
        const receipt = await waitForTransactionReceipt(wagmiConfig, { hash, chainId: aevum.id });
        if (receipt.status !== "success") throw new Error("The USDC transfer failed on chain. Nothing was taken.");
      } catch (e) {
        const msg = message(e);
        patch(hash, { status: "failed", error: msg, retry: undefined });
        setError(msg);
        setFailedAt("chain");
        setPhase("error");
        return;
      }
      await payout(o, hash);
    },
    [payout, patch, upsert],
  );

  /** After a bank-leg failure: try the payout again for the same transaction. */
  const retry = useCallback(() => {
    if (order.current && txHash) void payout(order.current, txHash);
  }, [payout, txHash]);

  const reset = useCallback(() => {
    setPhase("idle");
    setError(null);
    setTxHash(null);
    setStatus(null);
    setCanRetry(false);
    setFailedAt(null);
  }, []);

  return { phase, error, txHash, status, run, retry, reset, canRetry, failedAt };
}

/** Background check for bank payouts still processing (Wallet and Home activity). */
export function useActivitySync(address: Address | undefined) {
  const { activity, patch } = useActivity(address);
  const pending = activity.filter((a) => (a.kind === "naira" || a.kind === "fund") && a.status === "processing" && a.reference);
  const key = pending.map((a) => a.id).join(",");
  useEffect(() => {
    if (!key) return;
    let stop = false;
    const tick = async () => {
      for (const a of pending) {
        if (Date.now() - a.createdAt > 7 * 86_400_000) continue;
        if (a.kind === "fund") {
          // idempotent: also (re)sends the USDC if the first attempt didn't finish
          const f = await claimFunding(a.reference!).catch(() => null);
          if (stop) return;
          if (f && (f.state === "sent" || f.state === "failed" || f.txHash !== a.txHash)) {
            const next = fundActivity(f, a);
            patch(a.id, { status: next.status, txHash: next.txHash, error: next.error });
          }
          continue;
        }
        const res = await getPayout(a.reference!).catch(() => null);
        if (stop) return;
        if (res && res.status !== "pending" && res.status !== "queued" && res.status !== "received") patch(a.id, { status: activityStatus(res.status) });
      }
    };
    void tick();
    const id = window.setInterval(tick, 12_000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures the pending set
  }, [key, patch]);
}

/** Retry a failed bank payout from the activity list. */
export function useRetryPayout(address: Address | undefined) {
  const { patch } = useActivity(address);
  const [busy, setBusy] = useState<string | null>(null);
  const retry = useCallback(
    async (item: ActivityItem) => {
      if (!item.retry || !item.txHash) return;
      setBusy(item.id);
      patch(item.id, { status: "processing", error: undefined });
      try {
        const res = await requestPayout({ ...item.retry, txHash: item.txHash });
        const final = await settle(res.reference, res.status);
        if (final === "otp") throw new Error(otpMessage());
        patch(item.id, { status: activityStatus(final), error: isFailedStatus(final) ? `Paystack marked the transfer as ${final}.` : undefined });
      } catch (e) {
        patch(item.id, { status: "failed", error: message(e) });
      } finally {
        setBusy(null);
      }
    },
    [patch],
  );
  return { retry, busy };
}

/* ================================================================
   Crypto: USDC wallet to wallet, verified from the receipt
   ================================================================ */

export function useCryptoSend() {
  const { address } = useAccount();
  const { upsert, patch } = useActivity(address);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<Hex | null>(null);
  const [failedAt, setFailedAt] = useState<Phase | null>(null);

  const run = useCallback(
    async ({ to, amount }: { to: Address; amount: bigint }) => {
      setError(null);
      setTxHash(null);
      setPhase("sign");
      let hash: Hex;
      try {
        const wc = await walletOnAevum();
        hash = await wc.writeContract({
          address: USDC.address,
          abi: ERC20_ABI,
          functionName: "transfer",
          args: [to, amount],
          type: TX_TYPE,
          chain: aevum,
          account: wc.account,
        });
      } catch (e) {
        setError(cancelled(e) ? "You cancelled in your wallet. Nothing was sent." : message(e));
        setFailedAt("sign");
        setPhase("error");
        return;
      }
      setTxHash(hash);
      upsert({ id: hash, kind: "crypto", createdAt: Date.now(), status: "processing", usdc: amount.toString(), txHash: hash, to, toDetail: shortHex(to) });

      setPhase("chain");
      try {
        const receipt = await waitForTransactionReceipt(wagmiConfig, { hash, chainId: aevum.id });
        if (receipt.status !== "success") throw new Error("The transfer failed on chain. Nothing was sent.");
        const delivered = parseEventLogs({ abi: ERC20_ABI, eventName: "Transfer", logs: receipt.logs }).some(
          (l) => isAddressEqual(l.address, USDC.address) && isAddressEqual(l.args.to, to) && l.args.value === amount,
        );
        if (!delivered) throw new Error("We couldn’t find the USDC transfer in the receipt.");
        patch(hash, { status: "success" });
        setPhase("done");
      } catch (e) {
        const msg = message(e);
        patch(hash, { status: "failed", error: msg });
        setError(msg);
        setFailedAt("chain");
        setPhase("error");
      }
    },
    [patch, upsert],
  );

  const reset = useCallback(() => {
    setPhase("idle");
    setError(null);
    setTxHash(null);
    setFailedAt(null);
  }, []);

  return { phase, error, txHash, run, reset, failedAt };
}
