"use client";

import { useEffect, useRef, useState } from "react";
import { USDC } from "@/lib/chain";
import { formatNgn, formatUsdc, shortHex } from "@/lib/format";
import { useHideBalance } from "@/lib/local-store";
import { useRate } from "@/lib/payout/api";
import { usdcToKobo } from "@/lib/payout/math";
import { useWallet } from "@/lib/wallet";
import { Icon, Mark } from "../../icons";
import { Skeleton } from "../../ui/primitives";
import { cx } from "../../ui/cx";
import w from "./wallet.module.css";

/** Counts from the previous value to the new one (ease-out), for the balance figure. */
function useCountUp(target: number | null, ms = 900) {
  const [shown, setShown] = useState(target ?? 0);
  const from = useRef(target ?? 0);
  useEffect(() => {
    if (target === null) return;
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const v = a + (target - a) * (1 - Math.pow(1 - p, 4));
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

const two = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function since(ms: number, now: number) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ago`;
}

/** The wallet's hero: USDC balance, naira value, privacy toggle and refresh. */
export function BalanceCard({ compact = false }: { compact?: boolean }) {
  const wallet = useWallet();
  const rate = useRate();
  const [hidden, setHidden] = useHideBalance();
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, []);

  const usdcNum = wallet.usdc === undefined ? null : Number(wallet.usdc) / 1e6;
  const shown = useCountUp(usdcNum);
  const [whole, cents] = two.format(shown).split(".");
  const kobo = wallet.usdc !== undefined && rate.data ? usdcToKobo(wallet.usdc, rate.data.rate) : null;

  const copy = async () => {
    if (!wallet.address) return;
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <section aria-label="Wallet balance" className={cx(w.card, wallet.refreshing && w.sweeping, "animate-rise rounded-[28px]", compact ? "p-5 sm:p-6" : "p-6 sm:p-8")}>
      <div aria-hidden="true" className={w.aurora}>
        <span className={cx(w.blob, w.b1)} />
        <span className={cx(w.blob, w.b2)} />
        <span className={cx(w.blob, w.b3)} />
      </div>
      <span aria-hidden="true" className={w.grid} />
      <span aria-hidden="true" className={w.rings} />
      <span aria-hidden="true" className={w.grain} />
      <span aria-hidden="true" className={w.sheen} />

      <div className="relative z-[4] flex flex-col">
        {/* top row */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-[10px] bg-lime/15 text-lime shadow-[inset_0_0_0_1px_rgba(207,255,138,.3)]">
              <Mark className="size-[17px]" />
            </span>
            <span className="text-[13px] text-white/60">Total balance</span>
            <button
              type="button"
              onClick={() => setHidden(!hidden)}
              aria-label={hidden ? "Show balance" : "Hide balance"}
              aria-pressed={hidden}
              className="grid size-8 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <Icon name={hidden ? "eyeOff" : "eye"} className="size-[17px]" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="hidden items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-white/60 shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)] backdrop-blur sm:inline-flex">
              <span className="relative size-1.5 rounded-full bg-lime">
                <span className="absolute inset-0 animate-ping-soft rounded-full bg-lime" />
              </span>
              Aevum
            </span>
            <button
              type="button"
              onClick={() => void wallet.refresh()}
              disabled={wallet.refreshing}
              aria-label="Refresh balance"
              className="group grid size-9 place-items-center rounded-full bg-black/30 text-white/70 shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)] backdrop-blur transition hover:text-lime disabled:cursor-wait"
            >
              <Icon name="refresh" className={cx("size-4 transition-transform duration-700 ease-[var(--ease-soft)]", wallet.refreshing ? "animate-spin" : "group-hover:rotate-180")} />
            </button>
          </div>
        </div>

        {/* amount */}
        <div className={cx(compact ? "mt-6" : "mt-9")}>
          {wallet.isLoading ? (
            <Skeleton className="h-12 w-60 rounded-[14px]" />
          ) : (
            <p className="flex items-baseline gap-3" aria-live="polite">
              {hidden ? (
                <span className={cx(w.mask, "font-display text-[clamp(36px,6vw,54px)] leading-none")}>••••••</span>
              ) : (
                <span key={String(wallet.usdc)} className={cx(w.roll, "font-display leading-none tracking-[-0.045em] tabular-nums text-white", compact ? "text-[clamp(34px,5vw,46px)]" : "text-[clamp(40px,7vw,62px)]")}>
                  {usdcNum === null ? "—" : whole}
                  <span className="text-white/45">.{cents}</span>
                </span>
              )}
              <span className="font-mono text-[12px] uppercase tracking-[0.14em] text-white/50">{USDC.symbol}</span>
            </p>
          )}
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-white/55">
            {hidden ? (
              <span>≈ ₦ ••••••</span>
            ) : kobo !== null ? (
              <span>
                ≈ <span className="text-white/80">{formatNgn(kobo)}</span>
              </span>
            ) : (
              <Skeleton className="inline-block h-4 w-32 rounded-full" />
            )}
            {rate.data && <span className="font-mono text-[11px] text-white/35">@ {formatNgn(rate.data.rate)}</span>}
          </p>
        </div>

        {/* bottom row */}
        <div className={cx("flex flex-wrap items-center justify-between gap-3", compact ? "mt-6" : "mt-10")}>
          {wallet.address && (
            <button
              type="button"
              onClick={copy}
              className="group inline-flex h-9 items-center gap-2 rounded-full bg-black/35 pl-3 pr-2 font-mono text-[12px] text-white/75 shadow-[inset_0_0_0_1px_rgba(255,255,255,.08)] backdrop-blur transition hover:text-white"
            >
              {shortHex(wallet.address, 6, 4)}
              <span className={cx("grid size-6 place-items-center rounded-full transition", copied ? "bg-lime text-[#0b0b0b]" : "bg-white/10 group-hover:bg-lime/20 group-hover:text-lime")}>
                <Icon name={copied ? "check" : "copy"} className="size-3.5" strokeWidth={copied ? 2.6 : 1.8} />
              </span>
            </button>
          )}
          <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-white/35">
            {wallet.refreshing ? "Refreshing…" : wallet.updatedAt ? `Updated ${since(wallet.updatedAt, now)}` : ""}
          </span>
        </div>
      </div>
    </section>
  );
}

/** USDC amount that respects the hide-balance setting. */
export function Money({ usdc, className }: { usdc: bigint | undefined; className?: string }) {
  const [hidden] = useHideBalance();
  return <span className={className}>{hidden ? "••••" : usdc === undefined ? "—" : formatUsdc(usdc, { maxDecimals: 2 })}</span>;
}
