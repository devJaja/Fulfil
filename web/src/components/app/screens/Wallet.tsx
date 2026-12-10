"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { USDC } from "@/lib/chain";
import { formatGas, formatNgn, formatUsdc } from "@/lib/format";
import { useHideBalance } from "@/lib/local-store";
import { useRate } from "@/lib/payout/api";
import { APP_FEE_LABEL, usdcToKobo } from "@/lib/payout/math";
import { usdcAmountSchema } from "@/lib/validation/common";
import { useWallet } from "@/lib/wallet";
import { Icon, type IconName } from "../../icons";
import { Card, Skeleton } from "../../ui/primitives";
import { cx } from "../../ui/cx";
import { ActivityList } from "../wallet/ActivityList";
import { BalanceCard } from "../wallet/BalanceCard";
import { ReceiveDialog } from "../wallet/ReceiveDialog";

export default function WalletScreen() {
  const wallet = useWallet();
  const [receive, setReceive] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <BalanceCard />
          <ActionRow onReceive={() => setReceive(true)} />
          <Card className="animate-rise p-3 sm:p-4 [animation-delay:120ms]">
            <h2 className="px-2 pb-3 pt-1 font-display text-[16px] font-normal tracking-[-0.02em]">Activity</h2>
            <ActivityList filterable />
          </Card>
        </div>
        <aside className="flex flex-col gap-5 xl:sticky xl:top-[100px]">
          <Assets />
          <RateCard />
        </aside>
      </div>
      {wallet.address && <ReceiveDialog open={receive} address={wallet.address} onClose={() => setReceive(false)} />}
    </div>
  );
}

/* ---------- actions ---------- */

export function ActionRow({ onReceive }: { onReceive?: () => void }) {
  const actions: { label: string; icon: IconName; href?: string; onClick?: () => void; primary?: boolean }[] = [
    { label: "Add money", icon: "plus", href: "/app/fund", primary: true },
    { label: "Send naira", icon: "bank", href: "/app/send" },
    { label: "Send crypto", icon: "arrowUpRight", href: "/app/send?to=crypto" },
    ...(onReceive ? [{ label: "Receive", icon: "arrowDownLeft" as IconName, onClick: onReceive }] : []),
    { label: "Pay invoice", icon: "file", href: "/app/pay/invoice" },
  ];
  return (
    <div className={cx("grid gap-1.5 sm:gap-2.5", actions.length === 5 ? "grid-cols-5" : "grid-cols-4")}>
      {actions.map((a, i) => {
        const inner = (
          <>
            <span
              className={cx(
                "grid size-12 place-items-center rounded-[16px] transition-[background,color,transform] duration-500 ease-[var(--ease-spring)] group-hover:-translate-y-0.5 group-hover:scale-105",
                a.primary ? "bg-lime text-[#0b0b0b] shadow-[0_10px_30px_-10px_rgba(207,255,138,.6)]" : "bg-white/[.06] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)] group-hover:bg-white group-hover:text-[#0b0b0b]",
              )}
            >
              <Icon name={a.icon} className="size-5" strokeWidth={1.8} />
            </span>
            <span className="text-center text-[11px] leading-tight text-white/70 transition-colors group-hover:text-white sm:text-[12.5px]">{a.label}</span>
          </>
        );
        const cls = "group flex min-w-0 animate-rise flex-col items-center gap-2 rounded-[20px] py-3 outline-none transition-colors hover:bg-white/[.03] focus-visible:ring-2 focus-visible:ring-lime/50";
        const style = { animationDelay: `${60 + i * 40}ms` };
        return a.href ? (
          <Link key={a.label} href={a.href} className={cls} style={style}>
            {inner}
          </Link>
        ) : (
          <button key={a.label} type="button" onClick={a.onClick} className={cls} style={style}>
            {inner}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- assets ---------- */

function Assets() {
  const wallet = useWallet();
  const rate = useRate();
  const [hidden] = useHideBalance();
  const mask = (s: string) => (hidden ? "••••" : s);
  return (
    <Card className="animate-rise p-5 [animation-delay:80ms]">
      <h2 className="font-display text-[16px] font-normal tracking-[-0.02em]">Assets</h2>
      <ul className="mt-3 grid gap-1">
        <li className="flex items-center gap-3 rounded-[14px] p-2 transition-colors hover:bg-white/[.03]">
          <span className="grid size-10 place-items-center rounded-full bg-[radial-gradient(circle_at_30%_30%,#5fa8ff,#2775ca)] font-display text-[13px] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,.2)]">$</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] text-white">{USDC.symbol}</span>
            <span className="block text-[12px] text-white/45">USD Coin</span>
          </span>
          <span className="text-right">
            {wallet.isLoading ? (
              <Skeleton className="h-4 w-20 rounded-full" />
            ) : (
              <span className="block font-mono text-[13.5px] tabular-nums text-white">{mask(wallet.usdc === undefined ? "—" : formatUsdc(wallet.usdc, { maxDecimals: 2 }))}</span>
            )}
            <span className="block text-[11.5px] text-white/40">{wallet.usdc !== undefined && rate.data ? mask(`≈ ${formatNgn(usdcToKobo(wallet.usdc, rate.data.rate))}`) : " "}</span>
          </span>
        </li>
        <li className="flex items-center gap-3 rounded-[14px] p-2 transition-colors hover:bg-white/[.03]">
          <span className="grid size-10 place-items-center rounded-full bg-[conic-gradient(from_200deg,#cfff8a,#f8d35b,#ff7a1f,#cfff8a)] text-[#0b0b0b]">
            <Icon name="bolt" className="size-[18px]" strokeWidth={2} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] text-white">tQDAY</span>
            <span className={cx("block text-[12px]", wallet.lowGas ? "text-yellow" : "text-white/45")}>{wallet.lowGas ? "Low · top up for fees" : "Network fees"}</span>
          </span>
          <span className="font-mono text-[13.5px] tabular-nums text-white">{mask(wallet.gas === undefined ? "—" : formatGas(wallet.gas))}</span>
        </li>
      </ul>
    </Card>
  );
}

/* ---------- rate + converter ---------- */

function RateCard() {
  const rate = useRate();
  const [amount, setAmount] = useState("100");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const parsed = usdcAmountSchema().safeParse(amount);
  const ngn = parsed.success && rate.data ? usdcToKobo(parsed.data, rate.data.rate) : null;
  const ago = rate.data ? Math.max(0, Math.round((now - rate.data.updatedAt) / 1000)) : null;

  return (
    <Card className="animate-rise p-5 [animation-delay:140ms]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[16px] font-normal tracking-[-0.02em]">Rate</h2>
        <button
          type="button"
          onClick={() => void rate.refetch()}
          aria-label="Refresh rate"
          className="group grid size-8 place-items-center rounded-full text-white/50 transition hover:bg-white/[.07] hover:text-lime"
        >
          <Icon name="refresh" className={cx("size-4 transition-transform duration-700", rate.isFetching ? "animate-spin" : "group-hover:rotate-180")} />
        </button>
      </div>
      {rate.isLoading ? (
        <Skeleton className="mt-3 h-8 w-44 rounded-[10px]" />
      ) : rate.data ? (
        <p className="mt-2 font-display text-[24px] tracking-[-0.03em] text-white">
          {formatNgn(rate.data.rate)}
          <span className="ml-1.5 font-sans text-[12.5px] tracking-normal text-white/45">/ {USDC.symbol}</span>
        </p>
      ) : (
        <p className="mt-2 text-[13px] text-[#ff8a70]">Rate unavailable</p>
      )}
      {rate.data && (
        <p className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.1em] text-white/35">
          {rate.data.source} · {ago !== null && ago < 60 ? "live" : `${Math.floor((ago ?? 0) / 60)}m ago`}
        </p>
      )}

      <div className="mt-4 overflow-hidden rounded-[16px] shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)]">
        <label className="flex items-center gap-2 bg-white/[.03] px-3.5 py-3 focus-within:bg-white/[.05]">
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            aria-label={`Amount in ${USDC.symbol}`}
            className="min-w-0 flex-1 bg-transparent font-display text-[17px] text-white outline-none"
          />
          <span className="font-mono text-[11px] text-white/50">{USDC.symbol}</span>
        </label>
        <div className="flex items-center gap-2 border-t border-white/[.07] bg-black/20 px-3.5 py-3">
          <Icon name="swap" className="size-4 text-lime" />
          <span className="min-w-0 flex-1 truncate font-display text-[17px] text-white/85">{ngn === null ? "—" : formatNgn(ngn, { symbol: false })}</span>
          <span className="font-mono text-[11px] text-white/50">NGN</span>
        </div>
      </div>
      <p className="mt-3 text-[11.5px] text-white/40">Bank payouts: {APP_FEE_LABEL} fee</p>
    </Card>
  );
}
