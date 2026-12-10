"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAccount } from "wagmi";
import { isAddressEqual, type Address } from "viem";
import { USDC } from "@/lib/chain";
import { formatNgn, formatUsdc, shortHex } from "@/lib/format";
import { useRecentRecipients, type RecentRecipient } from "@/lib/local-store";
import { useAccountName, useBanks, useRate } from "@/lib/payout/api";
import { priceNaira, usdcToKobo } from "@/lib/payout/math";
import { useCryptoSend } from "@/lib/payout/send";
import { addressSchema, ngnAmountSchema, usdcAmountSchema } from "@/lib/validation/common";
import { useWallet } from "@/lib/wallet";
import { Icon } from "../../icons";
import { AmountInput } from "../../ui/AmountInput";
import { Banner, Button, ButtonLink, Card, Field, Input, PageHeader, Segmented } from "../../ui/primitives";
import { cx } from "../../ui/cx";
import { AddressAvatar } from "../WalletButton";
import { BankAvatar, BankSelect } from "../money/BankSelect";
import { NairaCheckout, type NairaRecipient } from "../money/NairaCheckout";
import { AccountNameStatus, BreakdownRow, ProgressSteps, SuccessMark, TxHashLink, type StepDef } from "../money/parts";

type Tab = "naira" | "crypto";

export default function SendScreen() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get("to") === "crypto" ? "crypto" : "naira");
  const { usdc } = useWallet();

  const switchTab = (t: Tab) => {
    setTab(t);
    const url = new URL(window.location.href);
    if (t === "crypto") url.searchParams.set("to", "crypto");
    else url.searchParams.delete("to");
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="mx-auto flex w-full max-w-[580px] flex-col gap-5">
      <PageHeader
        kicker="Send"
        title="Send money"
        actions={
          usdc !== undefined && (
            <span className="font-mono text-[12px] text-white/50">
              {formatUsdc(usdc, { maxDecimals: 2 })} {USDC.symbol}
            </span>
          )
        }
      />
      <Segmented
        label="Send as"
        value={tab}
        onChange={switchTab}
        options={[
          {
            value: "naira",
            label: (
              <span className="flex items-center justify-center gap-2">
                <Icon name="bank" className="size-4" /> Bank · NGN
              </span>
            ),
          },
          {
            value: "crypto",
            label: (
              <span className="flex items-center justify-center gap-2">
                <Icon name="coin" className="size-4" /> Crypto · {USDC.symbol}
              </span>
            ),
          },
        ]}
      />
      <Card className="animate-rise p-5 sm:p-6">{tab === "naira" ? <NairaSend /> : <CryptoSend />}</Card>
    </div>
  );
}

/* ================================================================
   Bank (NGN)
   ================================================================ */

const QUICK_NGN = [5_000, 10_000, 50_000, 100_000];

function NairaSend() {
  const { address } = useAccount();
  const { recipients, save } = useRecentRecipients(address);
  const banks = useBanks();
  const rate = useRate();
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [touched, setTouched] = useState(false);
  const [checkout, setCheckout] = useState<{ recipient: NairaRecipient; kobo: bigint } | null>(null);

  const lookup = useAccountName(bankCode, accountNumber);
  const kobo = ngnAmountSchema.safeParse(amount);
  const bank = banks.data?.find((b) => b.code === bankCode) ?? null;
  const usdcNeeded = kobo.success && rate.data ? priceNaira(kobo.data, rate.data.rate).total : null;
  const ready = !!bank && !!lookup.name && kobo.success;

  const pick = (r: RecentRecipient) => {
    setBankCode(r.bankCode);
    setAccountNumber(r.accountNumber);
  };

  const onSent = useCallback(() => {
    if (!checkout) return;
    const r = checkout.recipient;
    save({ id: `${r.bankCode}:${r.accountNumber}`, ...r, lastUsed: Date.now() });
  }, [checkout, save]);

  if (checkout) {
    return (
      <NairaCheckout
        recipient={checkout.recipient}
        kobo={checkout.kobo}
        onBack={() => setCheckout(null)}
        onSent={onSent}
        onDone={() => {
          setCheckout(null);
          setAmount("");
          setAccountNumber("");
          setBankCode("");
        }}
      />
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (ready) setCheckout({ recipient: { bankCode, bankName: bank.name, accountNumber, accountName: lookup.name! }, kobo: kobo.data });
      }}
    >
      {recipients.length > 0 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {recipients.slice(0, 8).map((r) => {
            const on = r.bankCode === bankCode && r.accountNumber === accountNumber;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => pick(r)}
                className={cx(
                  "flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-[12.5px] transition",
                  on ? "bg-lime/12 text-white shadow-[inset_0_0_0_1px_rgba(207,255,138,.4)]" : "bg-white/[.04] text-white/70 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)] hover:bg-white/[.07] hover:text-white",
                )}
              >
                <BankAvatar bank={{ code: r.bankCode, name: r.accountName }} className="size-7 rounded-full text-[9px]" />
                <span className="max-w-[120px] truncate capitalize">{r.accountName.toLowerCase().split(" ").slice(0, 2).join(" ")}</span>
              </button>
            );
          })}
        </div>
      )}

      <Field label="Bank" htmlFor="send-bank" error={touched && !bankCode ? "Choose a bank" : undefined}>
        <BankSelect id="send-bank" value={bankCode} onChange={(b) => setBankCode(b.code)} invalid={touched && !bankCode} />
      </Field>

      <Field label="Account number" htmlFor="send-account" error={touched && !/^\d{10}$/.test(accountNumber) ? "Account numbers have 10 digits" : undefined}>
        <Input
          id="send-account"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0123456789"
          maxLength={10}
          value={accountNumber}
          onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
          className="h-14 rounded-[17px] font-mono text-[17px] tracking-[0.14em]"
          aria-invalid={touched && !/^\d{10}$/.test(accountNumber)}
        />
      </Field>
      <AccountNameStatus lookup={lookup} />

      <Field label="Amount" htmlFor="send-amount" error={(touched || amount) && !kobo.success ? kobo.error?.issues[0]?.message : undefined}>
        <AmountInput
          id="send-amount"
          currency="NGN"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
          aria-invalid={(touched || !!amount) && !kobo.success}
        />
      </Field>
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {QUICK_NGN.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setAmount(String(n))}
              className="h-7 rounded-full bg-white/[.05] px-2.5 font-mono text-[11px] text-white/65 transition hover:bg-lime/12 hover:text-lime"
            >
              ₦{n >= 1000 ? `${n / 1000}k` : n}
            </button>
          ))}
        </div>
        <span className="font-mono text-[11.5px] text-white/45">
          {usdcNeeded !== null ? `≈ ${formatUsdc(usdcNeeded, { maxDecimals: 2 })} ${USDC.symbol}` : rate.data ? `1 ${USDC.symbol} = ${formatNgn(rate.data.rate)}` : ""}
        </span>
      </div>

      <Button type="submit" size="lg" block icon="arrowRight" disabled={touched && !ready} className="mt-1">
        Continue
      </Button>
    </form>
  );
}

/* ================================================================
   Crypto (USDC)
   ================================================================ */

const CRYPTO_STEPS: StepDef[] = [
  { phase: "sign", label: "Confirm in your wallet", icon: "wallet" },
  { phase: "chain", label: "Verifying on chain", icon: "shieldCheck" },
];

function CryptoSend() {
  const { address: me } = useAccount();
  const wallet = useWallet();
  const rate = useRate();
  const send = useCryptoSend();
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [touched, setTouched] = useState(false);
  const [review, setReview] = useState(false);

  const toCheck = addressSchema.safeParse(to);
  const self = toCheck.success && me && isAddressEqual(toCheck.data, me);
  const schema = useMemo(() => usdcAmountSchema({ max: wallet.usdc, maxMessage: "More than your balance" }), [wallet.usdc]);
  const amt = schema.safeParse(amount);
  const ready = toCheck.success && !self && amt.success;

  // show the new balance once a send lands
  const { refresh } = wallet;
  useEffect(() => {
    if (send.phase === "done") void refresh();
  }, [send.phase, refresh]);

  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) setTo(text);
    } catch {
      /* clipboard blocked */
    }
  };

  if (send.phase === "done" && amt.success && toCheck.success) {
    return (
      <div className="flex animate-rise flex-col items-center gap-6 py-4 text-center">
        <SuccessMark />
        <div>
          <p className="font-display text-[clamp(26px,4vw,34px)] tracking-[-0.03em]">
            {formatUsdc(amt.data)} {USDC.symbol}
          </p>
          <p className="mt-1.5 text-[14px] text-white/60">
            Sent and verified to <span className="font-mono text-white">{shortHex(toCheck.data)}</span>
          </p>
        </div>
        {send.txHash && <TxHashLink hash={send.txHash} />}
        <div className="flex flex-wrap justify-center gap-2.5">
          <ButtonLink href="/app/wallet" variant="secondary" icon="wallet">
            Wallet
          </ButtonLink>
          <Button
            icon="send"
            onClick={() => {
              send.reset();
              setReview(false);
              setAmount("");
              setTo("");
              setTouched(false);
            }}
          >
            Send another
          </Button>
        </div>
      </div>
    );
  }

  if (review && ready) {
    const busy = send.phase === "sign" || send.phase === "chain";
    return (
      <div className="flex animate-rise flex-col gap-5">
        <div className="text-center">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/45">You send</p>
          <p className="mt-2 font-display text-[clamp(28px,4.4vw,38px)] leading-none tracking-[-0.03em]">
            {formatUsdc(amt.data)} <span className="text-[0.5em] text-white/50">{USDC.symbol}</span>
          </p>
          {rate.data && <p className="mt-2 text-[12.5px] text-white/45">≈ {formatNgn(usdcToKobo(amt.data, rate.data.rate))}</p>}
        </div>
        {send.phase === "idle" ? (
          <dl className="divide-y divide-white/[.06] rounded-[18px] bg-white/[.03] px-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
            <BreakdownRow
              label="To"
              value={
                <span className="inline-flex items-center gap-2 font-mono text-[12.5px]">
                  <AddressAvatar address={toCheck.data} className="size-5" />
                  {shortHex(toCheck.data, 8, 6)}
                </span>
              }
            />
            <BreakdownRow label="Network" value="QDay Aevum" />
            <BreakdownRow label="App fee" value="Free" muted />
          </dl>
        ) : (
          <div className="mx-auto w-full max-w-[320px]">
            <ProgressSteps steps={CRYPTO_STEPS} phase={send.phase} failedAt={send.failedAt} />
          </div>
        )}
        {send.phase === "error" && (
          <Banner tone="danger" title="Not sent">
            {send.error}
          </Banner>
        )}
        <div className="flex gap-2.5">
          <Button
            variant="secondary"
            size="lg"
            aria-label="Back"
            disabled={busy}
            onClick={() => {
              send.reset();
              setReview(false);
            }}
          >
            <Icon name="arrowLeft" className="size-4" />
          </Button>
          <Button size="lg" className="min-w-0 flex-1" icon="arrowRight" loading={busy} onClick={() => void send.run({ to: toCheck.data as Address, amount: amt.data })}>
            {send.phase === "error" ? "Try again" : "Confirm & send"}
          </Button>
        </div>
      </div>
    );
  }

  // only complain about the address once it's complete (or on submit)
  const toError = touched || to.length >= 42 ? (!toCheck.success ? toCheck.error.issues[0]?.message : self ? "That’s your own wallet" : undefined) : undefined;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (ready) setReview(true);
      }}
    >
      <Field label="To" htmlFor="crypto-to" error={toError}>
        <div className="relative">
          <Input
            id="crypto-to"
            autoComplete="off"
            spellCheck={false}
            placeholder="0x… wallet address"
            value={to}
            onChange={(e) => setTo(e.target.value.trim())}
            className={cx("h-14 rounded-[17px] pr-24 font-mono text-[13.5px]", toCheck.success && "pl-12")}
            aria-invalid={!!toError}
          />
          {toCheck.success && <AddressAvatar address={toCheck.data} className="absolute left-4 top-1/2 size-6 -translate-y-1/2" />}
          <button
            type="button"
            onClick={paste}
            className="absolute right-2 top-1/2 flex h-9 -translate-y-1/2 items-center gap-1.5 rounded-[11px] bg-white/[.07] px-3 text-[12px] text-white/75 transition hover:bg-lime/15 hover:text-lime"
          >
            <Icon name="paste" className="size-3.5" /> Paste
          </button>
        </div>
      </Field>

      <Field label="Amount" htmlFor="crypto-amount" error={(touched || amount) && !amt.success ? amt.error?.issues[0]?.message : undefined}>
        <AmountInput
          id="crypto-amount"
          currency={USDC.symbol}
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
          onMax={wallet.usdc !== undefined ? () => setAmount(formatUsdc(wallet.usdc!).replace(/,/g, "")) : undefined}
          aria-invalid={(touched || !!amount) && !amt.success}
        />
      </Field>
      <div className="-mt-2 flex justify-between font-mono text-[11.5px] text-white/45">
        <span>Balance {wallet.usdc === undefined ? "—" : formatUsdc(wallet.usdc, { maxDecimals: 2 })}</span>
        {amt.success && rate.data && <span>≈ {formatNgn(usdcToKobo(amt.data, rate.data.rate))}</span>}
      </div>

      {wallet.lowGas && (
        <Banner tone="warn" icon="bolt" title="Low on network fee (tQDAY)">
          Top up tQDAY to send.
        </Banner>
      )}

      <Button type="submit" size="lg" block icon="arrowRight" disabled={touched && !ready} className="mt-1">
        Review
      </Button>
    </form>
  );
}
