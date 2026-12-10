"use client";

import { useState, type ReactNode } from "react";
import { useAccount, useDisconnect } from "wagmi";
import { aevum, explorerAddress, USDC } from "@/lib/chain";
import { formatNgn, maskAccount, shortHex } from "@/lib/format";
import { useHideBalance, useRecentRecipients } from "@/lib/local-store";
import { useRate } from "@/lib/payout/api";
import { APP_FEE_LABEL } from "@/lib/payout/math";
import { Icon } from "../../icons";
import { Button, Card, PageHeader } from "../../ui/primitives";
import { cx } from "../../ui/cx";
import { BankAvatar } from "../money/BankSelect";
import { AddressAvatar } from "../WalletButton";

export default function SettingsScreen() {
  const { address, connector } = useAccount();
  const { disconnect } = useDisconnect();
  const [hidden, setHidden] = useHideBalance();
  const { recipients, remove } = useRecentRecipients(address);
  const rate = useRate();
  const [copied, setCopied] = useState(false);
  if (!address) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-5">
      <PageHeader kicker="Settings" title="Settings" />

      <Section title="Wallet">
        <div className="flex flex-wrap items-center gap-4 p-4">
          <AddressAvatar address={address} className="size-12" />
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[14px] text-white">{shortHex(address, 8, 6)}</p>
            <p className="mt-0.5 text-[12.5px] text-white/45">
              {connector?.name ?? "Wallet"} · {aevum.name}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" icon={copied ? "check" : "copy"} onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </Button>
            <a
              href={explorerAddress(address)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View on explorer"
              className="grid size-9 place-items-center rounded-[12px] text-white/70 ring-1 ring-inset ring-white/12 transition hover:bg-white/[.07] hover:text-white"
            >
              <Icon name="arrowUpRight" className="size-4" />
            </a>
          </div>
        </div>
        <Row label="Disconnect" icon="logout" danger onClick={() => disconnect()} />
      </Section>

      <Section title="Privacy">
        <label className="flex cursor-pointer items-center gap-3 p-4">
          <span className="grid size-9 place-items-center rounded-[11px] bg-white/[.05] text-white/70">
            <Icon name={hidden ? "eyeOff" : "eye"} className="size-[18px]" />
          </span>
          <span className="flex-1 text-[14px] text-white">Hide balances</span>
          <Toggle checked={hidden} onChange={setHidden} label="Hide balances" />
        </label>
      </Section>

      <Section title="Saved recipients" aside={recipients.length > 0 && <span className="font-mono text-[11px] text-white/40">{recipients.length}</span>}>
        {recipients.length === 0 ? (
          <p className="p-4 text-[13px] text-white/45">People you pay are saved here.</p>
        ) : (
          <ul className="divide-y divide-white/[.05]">
            {recipients.map((r) => (
              <li key={r.id} className="group flex items-center gap-3 px-4 py-3">
                <BankAvatar bank={{ code: r.bankCode, name: r.bankName }} className="size-9" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] uppercase text-white">{r.accountName}</p>
                  <p className="truncate text-[12px] text-white/45">
                    {r.bankName} · {maskAccount(r.accountNumber)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => remove(r.id)}
                  aria-label={`Remove ${r.accountName}`}
                  className="grid size-8 place-items-center rounded-full text-white/35 transition hover:bg-red/15 hover:text-[#ff8a70] sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                >
                  <Icon name="trash" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Payouts">
        <dl className="divide-y divide-white/[.05]">
          <Info label="Bank payouts" value="Paystack" />
          <Info label="App fee" value={APP_FEE_LABEL} />
          <Info label="Rate" value={rate.data ? `1 ${USDC.symbol} = ${formatNgn(rate.data.rate)}` : "—"} />
          <Info label="Crypto sends" value="Free" />
        </dl>
      </Section>
    </div>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Card className="animate-rise overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[.06] px-4 py-3">
        <h2 className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">{title}</h2>
        {aside}
      </div>
      {children}
    </Card>
  );
}

function Row({ label, icon, onClick, danger }: { label: string; icon: "logout"; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cx("flex w-full items-center gap-3 border-t border-white/[.05] px-4 py-3 text-left text-[14px] transition hover:bg-white/[.03]", danger ? "text-[#ff8a70]" : "text-white")}>
      <span className={cx("grid size-9 place-items-center rounded-[11px]", danger ? "bg-red/10" : "bg-white/[.05]")}>
        <Icon name={icon} className="size-[18px]" />
      </span>
      {label}
    </button>
  );
}

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <dt className="text-[13.5px] text-white/55">{label}</dt>
      <dd className="text-right text-[13.5px] text-white">{value}</dd>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span className="relative inline-flex">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer absolute inset-0 cursor-pointer opacity-0" />
      <span
        aria-hidden="true"
        className="h-[26px] w-[46px] rounded-full bg-white/[.12] shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)] transition-colors duration-300 peer-checked:bg-lime peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lime"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-[3px] top-[3px] size-5 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,.4)] transition-transform duration-300 ease-[var(--ease-spring)] peer-checked:translate-x-5 peer-checked:bg-[#0b0b0b]"
      />
    </span>
  );
}
