"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { USDC } from "@/lib/chain";
import { formatNgn, formatUsdc } from "@/lib/format";
import { useSavedEmail } from "@/lib/local-store";
import { useRate } from "@/lib/payout/api";
import { useTopUp } from "@/lib/payout/fund";
import { APP_FEE_LABEL, FUND_REFERENCE_RE, MAX_FUND_KOBO, MIN_FUND_KOBO, priceFunding } from "@/lib/payout/math";
import { ngnAmountSchema } from "@/lib/validation/common";
import { useWallet } from "@/lib/wallet";
import { Icon } from "../../icons";
import { AmountInput } from "../../ui/AmountInput";
import { Banner, Button, ButtonLink, Card, Field, Input, PageHeader } from "../../ui/primitives";
import { BreakdownRow, ProgressSteps, SuccessMark, TxHashLink, type StepDef } from "../money/parts";

const QUICK = [5_000, 10_000, 50_000, 100_000];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STEPS: StepDef[] = [
  { phase: "sign", label: "Pay with Paystack", icon: "cash" },
  { phase: "chain", label: "Payment confirmed", icon: "shieldCheck" },
  { phase: "bank", label: "USDC sent to your wallet", icon: "coin" },
];

export default function FundScreen() {
  const params = useSearchParams();
  const ref = params.get("reference") ?? params.get("trxref");
  const resume = ref && FUND_REFERENCE_RE.test(ref) ? ref : null;
  const wallet = useWallet();

  // drop ?reference from the address bar once picked up
  useEffect(() => {
    if (!resume) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("reference");
    url.searchParams.delete("trxref");
    window.history.replaceState(null, "", url);
  }, [resume]);

  return (
    <div className="mx-auto flex w-full max-w-[580px] flex-col gap-5">
      <PageHeader
        kicker="Add money"
        title="Add naira"
        actions={
          wallet.usdc !== undefined && (
            <span className="font-mono text-[12px] text-white/50">
              {formatUsdc(wallet.usdc, { maxDecimals: 2 })} {USDC.symbol}
            </span>
          )
        }
      />
      <Card className="animate-rise p-5 sm:p-6">
        <TopUp resume={resume} />
      </Card>
    </div>
  );
}

function TopUp({ resume }: { resume: string | null }) {
  const rate = useRate();
  const wallet = useWallet();
  const top = useTopUp(resume);
  const [savedEmail, saveEmail] = useSavedEmail();
  const [amount, setAmount] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const mail = email ?? savedEmail;
  const parsed = ngnAmountSchema.safeParse(amount);
  const amountError = !parsed.success
    ? parsed.error.issues[0]?.message
    : parsed.data < MIN_FUND_KOBO
      ? "Minimum is ₦500"
      : parsed.data > MAX_FUND_KOBO
        ? "Maximum is ₦1,000,000"
        : null;
  const kobo = parsed.success && !amountError ? parsed.data : null;
  const price = kobo !== null && rate.data ? priceFunding(kobo, rate.data.rate) : null;
  const emailOk = EMAIL_RE.test(mail.trim());

  // show the new balance once the USDC lands
  const { refresh } = wallet;
  const landed = top.phase === "done" && top.status?.state === "sent";
  useEffect(() => {
    if (landed) void refresh();
  }, [landed, refresh]);

  /* ---------- done ---------- */
  if (top.phase === "done") {
    const usdc = top.status?.usdc ?? top.quote?.usdc;
    return (
      <div className="flex animate-rise flex-col items-center gap-6 py-4 text-center">
        <SuccessMark tone={landed ? "lime" : "yellow"} />
        <div>
          <p className="font-display text-[clamp(26px,4vw,34px)] tracking-[-0.03em]">
            +{usdc ? formatUsdc(BigInt(usdc), { maxDecimals: 2 }) : "—"} {USDC.symbol}
          </p>
          <p className="mt-1.5 text-[14px] text-white/60">{landed ? "Added to your wallet" : "Paid · USDC on its way"}</p>
        </div>
        {top.status?.txHash && <TxHashLink hash={top.status.txHash} />}
        <div className="flex flex-wrap justify-center gap-2.5">
          <ButtonLink href="/app/wallet" variant="secondary" icon="wallet">
            Wallet
          </ButtonLink>
          <Button
            icon="plus"
            onClick={() => {
              top.reset();
              setAmount("");
              setTouched(false);
            }}
          >
            Add more
          </Button>
        </div>
      </div>
    );
  }

  /* ---------- in progress / failed ---------- */
  if (top.phase !== "idle") {
    const q = top.quote ?? (top.status?.kobo ? { kobo: top.status.kobo, usdc: top.status.usdc ?? "0", fee: top.status.fee ?? "0", rate: top.status.rate ?? "0" } : null);
    return (
      <div className="flex flex-col gap-5">
        {q && (
          <div className="text-center">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/45">{formatNgn(BigInt(q.kobo))}</p>
            <p className="mt-1.5 font-display text-[28px] tracking-[-0.03em]">
              +{formatUsdc(BigInt(q.usdc), { maxDecimals: 2 })} <span className="font-sans text-[14px] text-white/45">{USDC.symbol}</span>
            </p>
          </div>
        )}
        <div className="rounded-[18px] bg-black/20 px-4 py-2">
          <ProgressSteps steps={STEPS} phase={top.phase} failedAt={top.failedAt} />
        </div>
        {top.notice && top.phase !== "error" && <p className="text-center text-[12.5px] text-white/50">{top.notice}</p>}
        {top.phase === "error" && (
          <>
            <Banner tone="danger" title={top.paid ? "Paid, but the USDC isn’t through yet" : "Couldn’t finish"}>
              {top.error}
            </Banner>
            <div className="flex gap-2.5">
              <Button variant="secondary" icon="arrowLeft" onClick={top.reset} className="min-w-0 flex-1">
                Back
              </Button>
              <Button icon="refresh" onClick={top.retry} className="min-w-0 flex-1">
                {top.reference && top.failedAt !== "sign" ? "Check again" : "Try again"}
              </Button>
            </div>
          </>
        )}
        {top.phase === "sign" && <p className="text-center text-[12.5px] text-white/45">Finish paying in the Paystack window</p>}
      </div>
    );
  }

  /* ---------- form ---------- */
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (kobo === null || !emailOk || !price) return;
        saveEmail(mail.trim().toLowerCase());
        void top.start({ kobo, email: mail.trim().toLowerCase() });
      }}
    >
      {top.notice && <Banner tone="info" title={top.notice} />}

      <Field label="Amount" htmlFor="fund-amount" error={(touched || amount) && amountError ? amountError : undefined}>
        <AmountInput
          id="fund-amount"
          currency="NGN"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
          aria-invalid={(touched || !!amount) && !!amountError}
          autoFocus
        />
      </Field>
      <div className="-mt-2 flex gap-1.5">
        {QUICK.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setAmount(String(n))}
            className="h-7 rounded-full bg-white/[.05] px-2.5 font-mono text-[11px] text-white/65 transition hover:bg-lime/12 hover:text-lime"
          >
            ₦{n / 1000}k
          </button>
        ))}
      </div>

      <dl className="divide-y divide-white/[.06] rounded-[16px] bg-black/20 px-4">
        <BreakdownRow label="Rate" value={rate.data ? `1 ${USDC.symbol} = ${formatNgn(rate.data.rate)}` : "—"} />
        <BreakdownRow label={`App fee · ${APP_FEE_LABEL}`} value={price ? formatNgn(price.fee) : "—"} muted />
        <BreakdownRow label="You get" value={price ? `${formatUsdc(price.usdc, { maxDecimals: 2 })} ${USDC.symbol}` : "—"} strong />
      </dl>

      <Field label="Email for receipt" htmlFor="fund-email" error={touched && !emailOk ? "Enter a valid email" : undefined}>
        <Input
          id="fund-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={mail}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={touched && !emailOk}
          className="h-12 rounded-[15px]"
        />
      </Field>

      <Button type="submit" size="lg" block icon="arrowRight" disabled={touched && (kobo === null || !emailOk)}>
        {kobo !== null ? `Pay ${formatNgn(kobo)}` : "Pay"}
      </Button>
      <p className="-mt-2 flex items-center justify-center gap-1.5 text-[11.5px] text-white/40">
        <Icon name="lock" className="size-3.5" /> Card, transfer or USSD · Paystack
      </p>
    </form>
  );
}
