"use client";

import { useEffect, useState, type ReactNode } from "react";
import { explorerTx } from "@/lib/chain";
import { shortHex } from "@/lib/format";
import type { Phase } from "@/lib/payout/send";
import { Icon, type IconName } from "../../icons";
import { Spinner } from "../../ui/primitives";
import { cx } from "../../ui/cx";

/* ---------- account name check ---------- */

export function AccountNameStatus({
  lookup,
}: {
  lookup: { ready: boolean; loading: boolean; name: string | null; error: string | null; retry: () => void };
}) {
  if (!lookup.ready) return null;
  return (
    <div aria-live="polite" className="animate-pop-in">
      {lookup.loading ? (
        <div className="flex h-12 items-center gap-2.5 rounded-[15px] bg-white/[.03] px-3.5 text-[13px] text-white/60 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
          <Spinner className="size-4 text-lime" /> Verifying account…
        </div>
      ) : lookup.name ? (
        <div className="flex h-12 items-center gap-3 rounded-[15px] bg-lime/[.07] px-3 shadow-[inset_0_0_0_1px_rgba(207,255,138,.28)]">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-lime text-[#0b0b0b]">
            <Icon name="check" className="size-4" strokeWidth={2.6} />
          </span>
          <span className="min-w-0 flex-1 truncate text-[14px] font-medium uppercase tracking-[0.01em] text-white">{lookup.name}</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-lime/80">Verified</span>
        </div>
      ) : (
        <div className="flex min-h-12 items-center gap-2.5 rounded-[15px] bg-red/[.07] px-3.5 py-2 text-[13px] text-[#ff9a85] shadow-[inset_0_0_0_1px_rgba(255,59,31,.28)]">
          <Icon name="alert" className="size-4 shrink-0" />
          <span className="flex-1">{lookup.error ?? "Couldn’t verify this account."}</span>
          <button type="button" onClick={lookup.retry} className="shrink-0 rounded-full px-2.5 py-1 text-[12px] text-white/70 hover:bg-white/10 hover:text-white">
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- breakdown ---------- */

export function BreakdownRow({ label, value, strong, muted, hint }: { label: ReactNode; value: ReactNode; strong?: boolean; muted?: boolean; hint?: ReactNode }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-4 py-2.5", strong && "pt-3.5")}>
      <dt className={cx("text-[13px]", strong ? "text-white" : "text-white/50")}>
        {label}
        {hint && <span className="ml-1.5 font-mono text-[10.5px] text-white/35">{hint}</span>}
      </dt>
      <dd className={cx("text-right tabular-nums", strong ? "font-display text-[18px] tracking-[-0.02em] text-lime" : muted ? "text-[13px] text-white/55" : "text-[13.5px] text-white")}>{value}</dd>
    </div>
  );
}

/* ---------- live countdown ---------- */

export function useSecondsLeft(until: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}

export function PriceTimer({ seconds, total = 90, onRefresh, loading }: { seconds: number; total?: number; onRefresh: () => void; loading?: boolean }) {
  const expired = seconds === 0;
  const pct = Math.min(1, seconds / total);
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={loading}
      title="Get a fresh rate"
      className={cx(
        "group inline-flex h-8 items-center gap-2 rounded-full pl-1.5 pr-3 font-mono text-[11px] tabular-nums transition",
        expired ? "bg-orange/15 text-[#ff9a6b]" : seconds <= 15 ? "bg-yellow/12 text-yellow" : "bg-white/[.06] text-white/70 hover:text-white",
      )}
    >
      <span className="relative grid size-5 place-items-center">
        {loading ? (
          <Spinner className="size-4" />
        ) : (
          <svg viewBox="0 0 20 20" className="size-5 -rotate-90">
            <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeOpacity=".2" strokeWidth="2" />
            <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={50.27} strokeDashoffset={50.27 * (1 - pct)} className="transition-[stroke-dashoffset] duration-300" />
          </svg>
        )}
      </span>
      {expired ? "Refresh rate" : `${seconds}s`}
    </button>
  );
}

/* ---------- progress ---------- */

export interface StepDef {
  phase: Exclude<Phase, "idle" | "done" | "error">;
  label: string;
  icon: IconName;
}

const ORDER: Phase[] = ["sign", "chain", "bank", "done"];

/** Vertical tracker: confirm in wallet → on chain → (bank) → done. */
export function ProgressSteps({ steps, phase, failedAt }: { steps: StepDef[]; phase: Phase; failedAt: Phase | null }) {
  const at = phase === "error" ? (failedAt ?? "sign") : phase;
  const idx = ORDER.indexOf(at);
  return (
    <ol className="grid gap-1">
      {steps.map((s, i) => {
        const me = ORDER.indexOf(s.phase);
        const state = phase === "error" && s.phase === at ? "error" : me < idx || phase === "done" ? "done" : me === idx ? "active" : "todo";
        return (
          <li key={s.phase} className="relative flex items-center gap-3.5 py-2">
            {i < steps.length - 1 && (
              <span aria-hidden="true" className="absolute left-[17px] top-[42px] h-[calc(100%-26px)] w-px overflow-hidden bg-white/10">
                <span className={cx("block h-full w-full origin-top bg-lime transition-transform duration-700 ease-[var(--ease-soft)]", state === "done" ? "scale-y-100" : "scale-y-0")} />
              </span>
            )}
            <span
              className={cx(
                "relative grid size-[35px] shrink-0 place-items-center rounded-full transition-colors duration-500",
                state === "done" && "bg-lime text-[#0b0b0b]",
                state === "active" && "bg-lime/12 text-lime shadow-[0_0_0_4px_rgba(207,255,138,.07)]",
                state === "error" && "bg-red/15 text-[#ff8a70]",
                state === "todo" && "bg-white/[.05] text-white/35",
              )}
            >
              {state === "active" ? <Spinner className="size-[18px]" /> : state === "done" ? <Icon name="check" className="size-4" strokeWidth={2.6} /> : state === "error" ? <Icon name="alert" className="size-4" /> : <Icon name={s.icon} className="size-4" />}
            </span>
            <span className={cx("text-[14px] transition-colors", state === "todo" ? "text-white/40" : state === "error" ? "text-[#ff9a85]" : "text-white")}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Explorer link for a transaction hash. */
export function TxHashLink({ hash, className }: { hash: string; className?: string }) {
  return (
    <a href={explorerTx(hash)} target="_blank" rel="noopener noreferrer" className={cx("inline-flex items-center gap-1 font-mono text-[12px] text-lime underline-offset-4 hover:underline", className)}>
      {shortHex(hash, 8, 6)}
      <Icon name="arrowUpRight" className="size-3.5" />
    </a>
  );
}

/** Big animated success mark. */
export function SuccessMark({ tone = "lime" }: { tone?: "lime" | "yellow" }) {
  return (
    <span className="relative mx-auto grid size-20 place-items-center">
      <span className={cx("absolute inset-0 animate-ping-soft rounded-full", tone === "lime" ? "bg-lime/25" : "bg-yellow/25")} />
      <span className={cx("relative grid size-20 animate-pop-in place-items-center rounded-full text-[#0b0b0b] shadow-[0_20px_50px_-10px_rgba(207,255,138,.45)]", tone === "lime" ? "bg-lime" : "bg-yellow")}>
        <Icon name={tone === "lime" ? "check" : "clock"} className="size-9" strokeWidth={2.4} />
      </span>
    </span>
  );
}
