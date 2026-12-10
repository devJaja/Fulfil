"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { USDC } from "@/lib/chain";
import { formatNgn, formatUsdc, maskAccount } from "@/lib/format";
import { createQuote } from "@/lib/payout/api";
import { APP_FEE_LABEL, QUOTE_TTL_MS, type QuoteDTO } from "@/lib/payout/math";
import { useNairaPayout } from "@/lib/payout/send";
import { useWallet } from "@/lib/wallet";
import { Icon } from "../../icons";
import { Banner, Button, ButtonLink, Skeleton } from "../../ui/primitives";
import { BankAvatar } from "./BankSelect";
import { BreakdownRow, PriceTimer, ProgressSteps, SuccessMark, TxHashLink, useSecondsLeft, type StepDef } from "./parts";

export interface NairaRecipient {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

const STEPS: StepDef[] = [
  { phase: "sign", label: "Confirm in your wallet", icon: "wallet" },
  { phase: "chain", label: "USDC received", icon: "coin" },
  { phase: "bank", label: "Paying the bank", icon: "bank" },
];

/**
 * Review → pay → done for a naira payout. Fetches a signed quote, shows the rate and
 * the 0.7% fee, then moves USDC to the treasury and has Paystack pay the bank.
 */
export function NairaCheckout({
  recipient,
  kobo,
  onBack,
  onDone,
  onSent,
}: {
  recipient: NairaRecipient;
  kobo: bigint;
  onBack: () => void;
  /** "Send another" after success. */
  onDone: () => void;
  /** Called once USDC has left the wallet (e.g. to save the recipient). */
  onSent?: () => void;
}) {
  const wallet = useWallet();
  const payout = useNairaPayout();
  const [quote, setQuote] = useState<{ token: string; quote: QuoteDTO } | null>(null);

  const fetchQuote = useMutation({ mutationFn: () => createQuote(kobo), onSuccess: setQuote });
  const { mutate: refreshQuote } = fetchQuote;
  useEffect(() => refreshQuote(), [refreshQuote]);

  // the USDC has left once the bank leg starts: show the new balance
  const { refresh } = wallet;
  useEffect(() => {
    if (payout.phase === "bank") void refresh();
  }, [payout.phase, refresh]);

  const seconds = useSecondsLeft(quote?.quote.expiresAt ?? null);
  const expired = !!quote && seconds === 0;

  const q = quote?.quote;
  const total = q ? BigInt(q.total) : null;
  const short = total !== null && wallet.usdc !== undefined && total > wallet.usdc;
  const busy = payout.phase === "sign" || payout.phase === "chain" || payout.phase === "bank";

  const send = useCallback(() => {
    if (!quote) return;
    void payout.run({ token: quote.token, quote: quote.quote, ...recipient }, { onFunded: onSent });
  }, [payout, quote, recipient, onSent]);

  /* ---------- done ---------- */
  if (payout.phase === "done") {
    const pending = payout.status !== "success";
    return (
      <div className="flex animate-rise flex-col items-center gap-6 py-4 text-center">
        <SuccessMark tone={pending ? "yellow" : "lime"} />
        <div>
          <p className="font-display text-[clamp(26px,4vw,34px)] tracking-[-0.03em]">{formatNgn(kobo)}</p>
          <p className="mt-1.5 text-[14px] text-white/60">
            {pending ? "Sent. The bank is processing it." : "Sent to"} {!pending && <span className="text-white">{recipient.accountName}</span>}
          </p>
        </div>
        <dl className="w-full max-w-[380px] divide-y divide-white/[.06] rounded-[18px] bg-white/[.03] px-4 text-left shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
          <BreakdownRow label="Bank" value={`${recipient.bankName} · ${maskAccount(recipient.accountNumber)}`} />
          {q && <BreakdownRow label="Paid" value={`${formatUsdc(BigInt(q.total))} ${USDC.symbol}`} />}
          {payout.txHash && <BreakdownRow label="Transaction" value={<TxHashLink hash={payout.txHash} />} />}
        </dl>
        <div className="flex flex-wrap justify-center gap-2.5">
          <ButtonLink href="/app/wallet" variant="secondary" icon="wallet">
            Wallet
          </ButtonLink>
          <Button icon="send" onClick={onDone}>
            Send another
          </Button>
        </div>
      </div>
    );
  }

  /* ---------- in progress / failed ---------- */
  if (payout.phase !== "idle") {
    return (
      <div className="flex animate-rise flex-col gap-6">
        <div className="text-center">
          <p className="font-display text-[clamp(24px,3.4vw,30px)] tracking-[-0.03em]">{formatNgn(kobo)}</p>
          <p className="mt-1 text-[13.5px] text-white/55">to {recipient.accountName}</p>
        </div>
        <div className="mx-auto w-full max-w-[340px]">
          <ProgressSteps steps={STEPS} phase={payout.phase} failedAt={payout.failedAt} />
        </div>
        {payout.txHash && (
          <p className="text-center text-[12px] text-white/45">
            Transaction <TxHashLink hash={payout.txHash} />
          </p>
        )}
        {payout.phase === "error" && (
          <Banner tone="danger" title={payout.canRetry ? "Bank payout didn’t go through" : "Not sent"}>
            {payout.error}
          </Banner>
        )}
        {payout.phase === "error" && (
          <div className="flex flex-wrap justify-center gap-2.5">
            {payout.canRetry ? (
              <Button icon="refresh" onClick={payout.retry}>
                Retry payout
              </Button>
            ) : (
              <>
                <Button variant="secondary" onClick={onBack}>
                  Edit
                </Button>
                <Button
                  icon="refresh"
                  onClick={() => {
                    payout.reset();
                    refreshQuote();
                  }}
                >
                  Try again
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  /* ---------- review ---------- */
  return (
    <div className="flex animate-rise flex-col gap-5">
      <div className="flex items-center gap-3 rounded-[18px] bg-white/[.03] p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
        <BankAvatar bank={{ code: recipient.bankCode, name: recipient.bankName }} className="size-11 rounded-[13px] text-[12px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px] font-medium uppercase text-white">{recipient.accountName}</p>
          <p className="truncate text-[12.5px] text-white/50">
            {recipient.bankName} · <span className="font-mono">{recipient.accountNumber}</span>
          </p>
        </div>
        <button type="button" onClick={onBack} className="rounded-full px-3 py-1.5 text-[12.5px] text-white/60 transition hover:bg-white/[.07] hover:text-white">
          Edit
        </button>
      </div>

      <div className="rounded-[22px] bg-[linear-gradient(160deg,rgba(207,255,138,.08),rgba(255,255,255,.02)_45%)] p-5 shadow-[inset_0_0_0_1px_rgba(207,255,138,.14)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/45">They receive</p>
            <p className="mt-1.5 font-display text-[clamp(26px,4vw,34px)] leading-none tracking-[-0.03em]">{formatNgn(kobo)}</p>
          </div>
          {q && <PriceTimer seconds={seconds} total={QUOTE_TTL_MS / 1000} loading={fetchQuote.isPending} onRefresh={() => refreshQuote()} />}
        </div>

        <dl className="mt-4 divide-y divide-white/[.06]">
          {!q ? (
            Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex justify-between py-3">
                <Skeleton className="h-3 w-24 rounded-full" />
                <Skeleton className="h-3 w-28 rounded-full" />
              </div>
            ))
          ) : (
            <>
              <BreakdownRow label="Rate" value={`1 ${USDC.symbol} = ${formatNgn(BigInt(q.rate))}`} />
              <BreakdownRow label="Converted" value={`${formatUsdc(BigInt(q.principal))} ${USDC.symbol}`} />
              <BreakdownRow label="App fee" hint={APP_FEE_LABEL} value={`${formatUsdc(BigInt(q.fee))} ${USDC.symbol}`} />
              <BreakdownRow label="Total from wallet" strong value={`${formatUsdc(BigInt(q.total))} ${USDC.symbol}`} />
            </>
          )}
        </dl>
        {q && wallet.usdc !== undefined && (
          <p className="mt-1 text-right text-[11.5px] text-white/40">Balance after: {formatUsdc(wallet.usdc > BigInt(q.total) ? wallet.usdc - BigInt(q.total) : BigInt(0), { maxDecimals: 2 })} {USDC.symbol}</p>
        )}
      </div>

      {fetchQuote.isError && (
        <Banner
          tone="danger"
          title="Couldn’t get a rate"
          action={
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => refreshQuote()}>
              Retry
            </Button>
          }
        >
          {(fetchQuote.error as Error).message}
        </Banner>
      )}
      {short && (
        <Banner tone="warn" icon="coin" title="Not enough USDC">
          You have {formatUsdc(wallet.usdc!, { maxDecimals: 2 })} {USDC.symbol}.
        </Banner>
      )}

      <div className="flex gap-2.5">
        <Button variant="secondary" size="lg" onClick={onBack} className="shrink-0" aria-label="Back">
          <Icon name="arrowLeft" className="size-4" />
        </Button>
        {expired ? (
          <Button size="lg" className="min-w-0 flex-1" icon="refresh" loading={fetchQuote.isPending} onClick={() => refreshQuote()}>
            Refresh rate
          </Button>
        ) : (
          <Button size="lg" className="min-w-0 flex-1" icon="arrowRight" disabled={!q || short || busy || fetchQuote.isPending} onClick={send}>
            Send {formatNgn(kobo)}
          </Button>
        )}
      </div>
    </div>
  );
}
