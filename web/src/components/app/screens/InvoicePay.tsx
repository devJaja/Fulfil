"use client";

import { useCallback, useMemo, useState } from "react";
import { useAccount } from "wagmi";
import { checkInvoicePayout, parseInvoice, SAMPLE_INVOICES, type ExtractedInvoice } from "@/lib/agent/invoice";
import { useRecentRecipients } from "@/lib/local-store";
import { useAccountName, useBanks, useRate } from "@/lib/payout/api";
import { matchBank } from "@/lib/payout/banks";
import { priceNaira } from "@/lib/payout/math";
import { ngnAmountSchema } from "@/lib/validation/common";
import { invoiceTextSchema } from "@/lib/validation/invoice";
import { useWallet } from "@/lib/wallet";
import { Icon } from "../../icons";
import { AmountInput } from "../../ui/AmountInput";
import { CheckRow } from "../../ui/CheckRow";
import { Banner, Button, Card, Checkbox, Field, Input, PageHeader, Textarea } from "../../ui/primitives";
import { BankSelect } from "../money/BankSelect";
import { NairaCheckout, type NairaRecipient } from "../money/NairaCheckout";
import { AccountNameStatus } from "../money/parts";
import { ProposalSkeleton } from "../skeletons";

export default function InvoicePayScreen() {
  const [text, setText] = useState("");
  const [reading, setReading] = useState(false);
  const [invoice, setInvoice] = useState<{ text: string; data: ExtractedInvoice } | null>(null);
  const valid = invoiceTextSchema.safeParse({ text });

  const read = async () => {
    if (!valid.success) return;
    setReading(true);
    const [data] = await Promise.all([parseInvoice(text), new Promise((r) => setTimeout(r, 700))]);
    setInvoice({ text, data });
    setReading(false);
  };

  const onFile = async (file: File | undefined) => {
    if (file) setText((await file.text()).slice(0, 10_000));
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader kicker="Invoice" title="Pay an invoice" />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
        <Card className="animate-rise p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" icon="file" onClick={() => setText(SAMPLE_INVOICES.clean)}>
              Sample
            </Button>
            <Button size="sm" variant="secondary" icon="alert" onClick={() => setText(SAMPLE_INVOICES.manipulated)}>
              Tricky sample
            </Button>
            <label className="relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-[12px] px-3 text-[12.5px] font-medium text-white/85 ring-1 ring-inset ring-white/12 transition focus-within:outline-2 focus-within:outline-lime hover:bg-white/[.07]">
              <Icon name="upload" className="size-4" />
              Upload .txt
              <input type="file" accept=".txt,text/plain" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
          </div>
          <Field
            label="Invoice"
            htmlFor="invoice-text"
            error={text.length > 0 && !valid.success ? valid.error.issues[0]?.message : undefined}
            aside={<span className="font-mono text-[11px] text-white/35">{text.length.toLocaleString()}/10,000</span>}
          >
            <Textarea id="invoice-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste invoice text…" rows={13} aria-invalid={text.length > 0 && !valid.success} />
          </Field>
          <Button className="mt-5" block size="lg" icon="chipSpark" loading={reading} disabled={!valid.success} onClick={read}>
            {invoice && invoice.text === text ? "Read again" : "Read invoice"}
          </Button>
        </Card>

        <div className="flex min-w-0 flex-col gap-6">
          {reading ? (
            <ProposalSkeleton />
          ) : invoice && invoice.text === text ? (
            <Proposal key={invoice.text} invoice={invoice.data} />
          ) : (
            <Card className="grid min-h-[300px] place-items-center p-8 text-center">
              <div>
                <span className="mx-auto grid size-14 place-items-center rounded-[18px] bg-lime/10 text-lime shadow-[inset_0_0_0_1px_rgba(207,255,138,.2)]">
                  <Icon name="chipSpark" className="size-6" />
                </span>
                <p className="mt-4 text-[14px] text-white/55">{invoice ? "Invoice changed. Read it again." : "Paste an invoice to start"}</p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/* ================================================================
   Fields → checks → checkout
   ================================================================ */

function Proposal({ invoice }: { invoice: ExtractedInvoice }) {
  const { address } = useAccount();
  const banks = useBanks();
  const rate = useRate();
  const wallet = useWallet();
  const { recipients, save } = useRecentRecipients(address);

  const [payee, setPayee] = useState(invoice.payeeName);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState(invoice.accountNumber);
  const [amount, setAmount] = useState(invoice.amount);
  // a confirmation only counts for the exact details it was given for
  const [confirmedFor, setConfirmedFor] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<{ recipient: NairaRecipient; kobo: bigint } | null>(null);

  // map the invoice's bank name onto Paystack's list once it loads
  const matched = useMemo(() => matchBank(invoice.bankName, banks.data ?? []), [invoice.bankName, banks.data]);
  const code = bankCode || matched?.code || "";
  const bank = banks.data?.find((b) => b.code === code) ?? null;

  const lookup = useAccountName(code, accountNumber);
  const kobo = ngnAmountSchema.safeParse(amount);
  const needed = kobo.success && rate.data ? priceNaira(kobo.data, rate.data.rate).total : null;
  const paidBefore = recipients.some((r) => r.bankCode === code && r.accountNumber === accountNumber);

  const result =
    lookup.name && kobo.success
      ? checkInvoicePayout({ invoicePayee: payee, accountName: lookup.name, flags: invoice.flags, needed, balance: wallet.usdc, paidBefore })
      : null;
  const signature = `${payee}|${code}|${accountNumber}|${amount}`;
  const confirmed = confirmedFor === signature;
  const ready = !!result && !!bank && result.verdict !== "blocked" && (result.verdict === "ok" || confirmed);

  const onSent = useCallback(() => {
    if (!checkout) return;
    const r = checkout.recipient;
    save({ id: `${r.bankCode}:${r.accountNumber}`, ...r, lastUsed: Date.now() });
  }, [checkout, save]);

  if (checkout) {
    return (
      <Card className="animate-rise p-5 sm:p-6">
        <NairaCheckout recipient={checkout.recipient} kobo={checkout.kobo} onBack={() => setCheckout(null)} onSent={onSent} onDone={() => setCheckout(null)} />
      </Card>
    );
  }

  return (
    <>
      <Card className="animate-rise p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="font-display text-[17px] font-normal tracking-[-0.02em]">Payment details</h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-lime/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-lime">
            <Icon name="chipSpark" className="size-3" /> Extracted
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Payee" htmlFor="inv-payee" className="sm:col-span-2">
            <Input id="inv-payee" value={payee} onChange={(e) => setPayee(e.target.value)} />
          </Field>
          <Field
            label="Bank"
            htmlFor="inv-bank"
            className="sm:col-span-2"
            hint={!code && invoice.bankName ? `Invoice says “${invoice.bankName}”. Pick it from the list.` : undefined}
          >
            <BankSelect id="inv-bank" value={code} onChange={(b) => setBankCode(b.code)} />
          </Field>
          <Field label="Account number" htmlFor="inv-account" error={accountNumber && !/^\d{10}$/.test(accountNumber) ? "10 digits" : undefined}>
            <Input
              id="inv-account"
              inputMode="numeric"
              maxLength={10}
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
              className="font-mono tracking-[0.12em]"
            />
          </Field>
          <Field label="Amount" htmlFor="inv-amount" error={amount && !kobo.success ? kobo.error.issues[0]?.message : undefined}>
            <AmountInput id="inv-amount" currency="NGN" className="h-12 rounded-[15px]" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))} />
          </Field>
        </div>
        <div className="mt-4">
          <AccountNameStatus lookup={lookup} />
        </div>
        {invoice.currency !== "NGN" && (
          <div className="mt-4">
            <Banner tone="warn" title={`Invoice is in ${invoice.currency}`}>
              Only naira invoices can be paid.
            </Banner>
          </div>
        )}
      </Card>

      <Card className="animate-rise p-5 sm:p-6 [animation-delay:60ms]">
        <h2 className="mb-2 font-display text-[17px] font-normal tracking-[-0.02em]">Checks</h2>
        {!result ? (
          <p className="py-3 text-[13px] text-white/50">{lookup.loading ? "Verifying account…" : "Complete the details to run checks."}</p>
        ) : (
          <>
            <ul className="divide-y divide-white/[.06]">
              {result.checks.map((c) => (
                <CheckRow key={c.id} status={c.status} label={c.label} detail={c.detail} />
              ))}
            </ul>
            {invoice.flags.length > 0 && (
              <ul className="mt-2 grid gap-1.5 rounded-[16px] bg-red/[.06] p-3.5 shadow-[inset_0_0_0_1px_rgba(255,59,31,.25)]">
                {invoice.flags.map((f) => (
                  <li key={f.id} className="font-mono text-[11.5px] text-white/60">
                    “{f.excerpt}”
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4" aria-live="polite">
              {result.verdict === "blocked" ? (
                <Banner tone="danger" icon="shieldCheck" title="Blocked">
                  {result.reasons[0]}
                </Banner>
              ) : result.verdict === "needs-confirmation" ? (
                <Checkbox
                  id="inv-confirm"
                  className="rounded-[16px] bg-yellow/[.06] shadow-[inset_0_0_0_1px_rgba(248,211,91,.25)]"
                  checked={confirmed}
                  onChange={(e) => setConfirmedFor(e.target.checked ? signature : null)}
                  label={`I’ve checked this payment to ${lookup.name}`}
                />
              ) : (
                <Banner tone="success" title="All checks passed" />
              )}
            </div>
          </>
        )}
        <Button
          className="mt-5"
          block
          size="lg"
          icon="arrowRight"
          disabled={!ready}
          onClick={() => ready && bank && kobo.success && setCheckout({ recipient: { bankCode: code, bankName: bank.name, accountNumber, accountName: lookup.name! }, kobo: kobo.data })}
        >
          Continue
        </Button>
      </Card>
    </>
  );
}
