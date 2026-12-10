"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { USDC } from "@/lib/chain";
import { formatNgn, formatUsdc } from "@/lib/format";
import { useActivity, useHideBalance, type ActivityItem } from "@/lib/local-store";
import { useActivitySync, useRetryPayout } from "@/lib/payout/send";
import { Icon } from "../../icons";
import { Button, ButtonLink } from "../../ui/primitives";
import { cx } from "../../ui/cx";
import { AddressAvatar } from "../WalletButton";
import { BreakdownRow, TxHashLink } from "../money/parts";

const STATUS = {
  sending: { label: "Sending", cls: "bg-white/[.07] text-white/70" },
  processing: { label: "Processing", cls: "bg-yellow/12 text-yellow" },
  success: { label: "Sent", cls: "bg-lime/12 text-lime" },
  failed: { label: "Failed", cls: "bg-red/12 text-[#ff8a70]" },
} as const;

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
function when(ms: number) {
  const d = Date.now() - ms;
  if (d < 60_000) return "Just now";
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (new Date(ms).toDateString() === new Date().toDateString()) return time.format(ms);
  return day.format(ms);
}

type Filter = "all" | "fund" | "naira" | "crypto";
const FILTER_LABEL: Record<Filter, string> = { all: "All", fund: "Added", naira: "Bank", crypto: "Crypto" };

/** Sent payments from this device, newest first. Bank payouts still processing are re-checked in the background. */
export function ActivityList({ limit, filterable = false }: { limit?: number; filterable?: boolean }) {
  const { address } = useAccount();
  const { activity } = useActivity(address);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const { retry, busy } = useRetryPayout(address);
  useActivitySync(address);

  const items = activity.filter((a) => filter === "all" || a.kind === filter).slice(0, limit);

  return (
    <div>
      {filterable && activity.length > 0 && (
        <div className="mb-3 flex gap-1.5 px-1">
          {(["all", "fund", "naira", "crypto"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cx("h-8 rounded-full px-3.5 text-[12.5px] transition", filter === f ? "bg-white text-[#0b0b0b]" : "bg-white/[.05] text-white/65 hover:bg-white/[.09] hover:text-white")}
            >
              {FILTER_LABEL[f]}
            </button>
          ))}
        </div>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-[16px] bg-white/[.05] text-white/40">
            <Icon name="clock" className="size-5" />
          </span>
          <p className="text-[13.5px] text-white/50">No activity yet</p>
          <ButtonLink href="/app/send" size="sm" icon="arrowRight">
            Send money
          </ButtonLink>
        </div>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {items.map((a) => (
            <Row key={a.id} item={a} open={open === a.id} onToggle={() => setOpen(open === a.id ? null : a.id)} onRetry={() => void retry(a)} retrying={busy === a.id} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ item: a, open, onToggle, onRetry, retrying }: { item: ActivityItem; open: boolean; onToggle: () => void; onRetry: () => void; retrying: boolean }) {
  const [hidden] = useHideBalance();
  const fund = a.kind === "fund";
  const st = fund && a.status === "success" ? { ...STATUS.success, label: "Received" } : STATUS[a.status];
  const naira = a.kind === "naira";
  return (
    <li className={cx("rounded-[16px] transition-colors", open && "bg-white/[.035]")}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="group flex w-full items-center gap-3 rounded-[16px] p-2.5 text-left transition-colors hover:bg-white/[.04]">
        {fund ? (
          <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-lime text-[#0b0b0b]">
            <Icon name="arrowDownLeft" className="size-[18px]" strokeWidth={2} />
          </span>
        ) : naira ? (
          <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-lime/10 text-lime shadow-[inset_0_0_0_1px_rgba(207,255,138,.2)]">
            <Icon name="bank" className="size-[18px]" />
          </span>
        ) : (
          <span className="relative shrink-0">
            <AddressAvatar address={a.to} className="size-10" />
            <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-[#0b0b0b] text-lime">
              <Icon name="arrowUpRight" className="size-2.5" strokeWidth={2.4} />
            </span>
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className={cx("block truncate text-[14px] text-white", naira ? "uppercase" : !fund && "font-mono text-[13px]")}>{naira || fund ? a.to : a.toDetail}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-white/45">
            <span className="truncate">{naira || fund ? a.toDetail : "USDC transfer"}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">{when(a.createdAt)}</span>
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-mono text-[13.5px] tabular-nums text-white">
            {hidden
              ? "••••"
              : fund
                ? `+${formatUsdc(BigInt(a.usdc), { maxDecimals: 2 })}`
                : naira && a.kobo
                  ? `−${formatNgn(BigInt(a.kobo))}`
                  : `−${formatUsdc(BigInt(a.usdc), { maxDecimals: 2 })}`}
          </span>
          <span className={cx("mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.1em]", st.cls)}>
            {a.status === "processing" && <span className="size-1 animate-pulse rounded-full bg-current" />}
            {st.label}
          </span>
        </span>
      </button>

      {open && (
        <div className="animate-pop-in px-3 pb-3">
          <dl className="divide-y divide-white/[.06] rounded-[14px] bg-black/25 px-3.5">
            {fund && a.kobo && <BreakdownRow label="You paid" value={formatNgn(BigInt(a.kobo))} />}
            {naira && a.kobo && <BreakdownRow label="They received" value={formatNgn(BigInt(a.kobo))} />}
            {(naira || fund) && a.rate && <BreakdownRow label="Rate" value={`1 ${USDC.symbol} = ${formatNgn(BigInt(a.rate))}`} />}
            {fund && a.feeKobo && <BreakdownRow label="App fee" value={formatNgn(BigInt(a.feeKobo))} />}
            {naira && a.fee && <BreakdownRow label="App fee" value={`${formatUsdc(BigInt(a.fee))} ${USDC.symbol}`} />}
            <BreakdownRow label={fund ? "You received" : "Total"} value={`${formatUsdc(BigInt(a.usdc))} ${USDC.symbol}`} />
            {a.txHash && <BreakdownRow label="Transaction" value={<TxHashLink hash={a.txHash} />} />}
            {a.reference && <BreakdownRow label="Reference" value={<span className="font-mono text-[11.5px] text-white/70">{a.reference}</span>} />}
          </dl>
          {a.status === "failed" && a.error && <p className="mt-2.5 px-1 text-[12.5px] leading-relaxed text-[#ff9a85]">{a.error}</p>}
          {a.status === "failed" && a.retry && (
            <Button size="sm" icon="refresh" loading={retrying} onClick={onRetry} className="mt-2.5">
              Retry payout
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
