"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { USDC } from "@/lib/chain";
import { formatNgn, formatUsdc } from "@/lib/format";
import { buildInsights, change, RANGES, type Insights, type RangeKey } from "@/lib/insights";
import { useActivity, useHideBalance } from "@/lib/local-store";
import { useRate, useRateHistory } from "@/lib/payout/api";
import { APP_FEE_LABEL, usdcToKobo } from "@/lib/payout/math";
import { useWallet } from "@/lib/wallet";
import { Icon, type IconName } from "../../icons";
import { Banner, Button, ButtonLink, Card, Segmented, Skeleton } from "../../ui/primitives";
import { cx } from "../../ui/cx";
import { ChartTable, Legend, LineChart, RankBar, SERIES, SplitBar, Sparkline, StackedColumns, STATUS, ThinBar } from "../home/charts";
import { ActivityList } from "../wallet/ActivityList";
import { ReceiveDialog } from "../wallet/ReceiveDialog";

const ONE_USDC = 10 ** USDC.decimals;
const num = (v: bigint) => Number(v) / ONE_USDC;
const usdcFmt = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
/** Two decimals always, so a table column lines up. */
const cell = new Intl.NumberFormat("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactFmt = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
/** 1,284 / 12.9K: full under 10,000, compact above. */
const auto = (n: number) => (Math.abs(n) >= 10_000 ? compactFmt.format(n) : usdcFmt.format(n));
const usdcText = (n: number) => `${usdcFmt.format(n)} ${USDC.symbol}`;
const nairaShort = (kobo: bigint) => `₦${auto(Number(kobo) / 100)}`;
const day = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const dayLong = new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric" });
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The time, refreshed every minute (never read during render). */
function useNow(every = 60_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(id);
  }, [every]);
  return now;
}

const greeting = (now: number) => {
  const h = new Date(now).getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

export default function Dashboard() {
  const wallet = useWallet();
  const { activity } = useActivity(wallet.address);
  const [range, setRange] = useState<RangeKey>("30d");
  const [receive, setReceive] = useState(false);
  const now = useNow();
  const data = useMemo(() => buildInsights(activity, range, now), [activity, range, now]);

  return (
    <div className="flex flex-col gap-5">
      {wallet.isError && (
        <Banner
          tone="danger"
          title="Couldn’t load your balance"
          action={
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => void wallet.refresh()}>
              Retry
            </Button>
          }
        />
      )}

      <header className="flex animate-rise flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-lime/80">Overview</p>
          <h1 className="mt-1.5 font-display text-[clamp(22px,2.2vw,28px)] font-normal tracking-[-0.03em] text-white">{greeting(now)}</h1>
        </div>
        <Segmented<RangeKey>
          label="Period"
          value={range}
          onChange={setRange}
          options={(Object.keys(RANGES) as RangeKey[]).map((k) => ({ value: k, label: RANGES[k].label }))}
        />
      </header>

      <Kpis data={data} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <Spending data={data} range={range} className="xl:col-span-2" />
        <QuickLinks onReceive={() => setReceive(true)} />
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <Split data={data} />
        <Status data={data} />
        <RateTrend range={range} className="md:col-span-2 xl:col-span-1" />
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <TopRecipients data={data} />
        <Highlights data={data} />
        <Card className="animate-rise p-3 sm:p-4 md:col-span-2 xl:col-span-1 [animation-delay:200ms]">
          <div className="flex items-center justify-between px-2 pb-2 pt-1">
            <h2 className="font-display text-[16px] font-normal tracking-[-0.02em]">Recent</h2>
            <Link href="/app/wallet" className="group inline-flex items-center gap-1 text-[12.5px] text-white/50 transition hover:text-lime">
              All <Icon name="arrowRight" className="size-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
          <ActivityList limit={4} />
        </Card>
      </div>

      {wallet.address && <ReceiveDialog open={receive} address={wallet.address} onClose={() => setReceive(false)} />}
    </div>
  );
}

/* ---------- shared card bits ---------- */

function Title({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <h2 className="font-display text-[16px] font-normal tracking-[-0.02em] text-white">{children}</h2>
      {right}
    </div>
  );
}

type View = "chart" | "table";
function ViewToggle({ value, onChange }: { value: View; onChange: (v: View) => void }) {
  return (
    <Segmented<View>
      size="sm"
      label="View"
      value={value}
      onChange={onChange}
      options={[
        { value: "chart", label: "Chart" },
        { value: "table", label: "Table" },
      ]}
    />
  );
}

function Empty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
      <span className="grid size-10 place-items-center rounded-[14px] bg-white/[.05] text-white/35">
        <Icon name={icon} className="size-[18px]" />
      </span>
      <p className="text-[12.5px] text-white/45">{children}</p>
    </div>
  );
}

/* ---------- KPI tiles ---------- */

function Kpis({ data }: { data: Insights }) {
  const wallet = useWallet();
  const rate = useRate();
  const [hidden] = useHideBalance();
  const spark = (pick: (b: Insights["buckets"][number]) => bigint) => data.buckets.map((b) => num(pick(b)));

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <Kpi
        href="/app/wallet"
        label="Balance"
        icon="wallet"
        delay={40}
        value={
          wallet.isLoading ? (
            <Skeleton className="h-7 w-24 rounded-full" />
          ) : hidden ? (
            "••••"
          ) : wallet.usdc === undefined ? (
            "—"
          ) : (
            <>
              {formatUsdc(wallet.usdc, { maxDecimals: 2 })}
              <Unit>{USDC.symbol}</Unit>
            </>
          )
        }
        hint={!hidden && wallet.usdc !== undefined && rate.data ? `≈ ${formatNgn(usdcToKobo(wallet.usdc, rate.data.rate))}` : " "}
        foot={
          <span className="inline-flex items-center gap-1 text-[12px] text-white/45 transition-colors group-hover:text-lime">
            {data.added.count > 0 && !hidden ? `+${auto(num(data.added.usdc))} added` : "Wallet"}
            <Icon name="arrowRight" className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        }
      />
      <Kpi
        href="/app/send"
        label="To banks"
        icon="bank"
        delay={80}
        value={nairaShort(data.bank.kobo)}
        hint={`${data.bank.count} ${data.bank.count === 1 ? "payout" : "payouts"}`}
        foot={<Sparkline values={spark((b) => b.bank)} />}
      />
      <Kpi
        href="/app/send?to=crypto"
        label="Crypto sent"
        icon="arrowUpRight"
        delay={120}
        value={
          <>
            {auto(num(data.crypto.usdc))}
            <Unit>{USDC.symbol}</Unit>
          </>
        }
        hint={`${data.crypto.count} ${data.crypto.count === 1 ? "send" : "sends"}`}
        foot={<Sparkline values={spark((b) => b.crypto)} />}
      />
      <Kpi
        href="/app/settings"
        label="Fees"
        icon="coin"
        delay={160}
        value={
          <>
            {usdcFmt.format(num(data.fees))}
            <Unit>{USDC.symbol}</Unit>
          </>
        }
        hint={`${APP_FEE_LABEL} on naira`}
        foot={<Sparkline values={spark((b) => b.fees)} />}
      />
    </div>
  );
}

const Unit = ({ children }: { children: ReactNode }) => <span className="ml-1 font-sans text-[11.5px] tracking-normal text-white/40">{children}</span>;

function Kpi({ href, label, icon, value, hint, foot, delay }: { href: string; label: string; icon: IconName; value: ReactNode; hint: string; foot: ReactNode; delay: number }) {
  return (
    <Link href={href} className="group animate-rise rounded-[26px] outline-none focus-visible:ring-2 focus-visible:ring-lime/50" style={{ animationDelay: `${delay}ms` }}>
      <Card interactive className="flex h-full flex-col gap-3 p-4 sm:p-5">
        <div className="relative flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">{label}</span>
          <span className="grid size-8 place-items-center rounded-[11px] bg-white/[.05] text-white/60 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)] transition-colors group-hover:bg-lime group-hover:text-[#0b0b0b]">
            <Icon name={icon} className="size-4" />
          </span>
        </div>
        <div className="relative min-w-0">
          <p className="truncate font-display text-[clamp(18px,1.9vw,24px)] font-normal tracking-[-0.03em] text-white">{value}</p>
          <p className="mt-1 truncate text-[12px] text-white/45">{hint}</p>
        </div>
        <div className="relative mt-auto">{foot}</div>
      </Card>
    </Link>
  );
}

/* ---------- spending over time ---------- */

function Spending({ data, range, className }: { data: Insights; range: RangeKey; className?: string }) {
  const rate = useRate();
  const [view, setView] = useState<View>("chart");
  const delta = change(data.sent, data.prevSent);
  const week = data.bucket === "week";
  const rows = data.buckets.map((b) => ({
    title: week ? `Week of ${day.format(b.start)}` : dayLong.format(b.start),
    short: day.format(b.start),
    values: [num(b.bank), num(b.crypto)],
  }));
  const series = [SERIES.bank, SERIES.crypto];

  return (
    <Card className={cx("flex animate-rise flex-col gap-4 p-5 sm:p-6 [animation-delay:120ms]", className)}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">Sent · {RANGES[range].label}</h2>
          <p className="mt-2 font-display text-[clamp(30px,3.6vw,44px)] font-normal leading-none tracking-[-0.04em] text-white">
            {usdcFmt.format(num(data.sent))}
            <span className="ml-2 font-sans text-[13px] tracking-normal text-white/40">{USDC.symbol}</span>
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-white/50">
            {rate.data && <span>≈ {formatNgn(usdcToKobo(data.sent, rate.data.rate))}</span>}
            {delta !== null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/[.06] px-2 py-0.5 text-white/70">
                <Icon name="arrowUp" className={cx("size-3", delta < 0 && "rotate-180")} />
                {Math.abs(delta) >= 1000 ? ">999" : Math.abs(delta).toFixed(0)}% vs previous
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-col items-end gap-3">
          <ViewToggle value={view} onChange={setView} />
          <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />
        </div>
      </div>

      {view === "table" ? (
        <ChartTable
          caption={`USDC sent per ${week ? "week" : "day"}`}
          head={[week ? "Week of" : "Day", "Bank", "Crypto", "Total"]}
          rows={[...rows].reverse().map((r) => [r.title.replace("Week of ", ""), cell.format(r.values[0]!), cell.format(r.values[1]!), cell.format(r.values[0]! + r.values[1]!)])}
        />
      ) : (
        <div className="relative">
          <StackedColumns
            data={rows}
            series={series}
            format={usdcText}
            label={`USDC sent per ${week ? "week" : "day"}, bank and crypto. ${usdcFmt.format(num(data.sent))} ${USDC.symbol} in total.`}
          />
          {data.sent === BigInt(0) && (
            <div className="absolute inset-x-0 top-[34%] flex flex-col items-center gap-3 text-center">
              <p className="text-[13px] text-white/55">Nothing sent in this period</p>
              <ButtonLink href="/app/send" size="sm" icon="arrowUpRight">
                Send money
              </ButtonLink>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

/* ---------- quick links ---------- */

function QuickLinks({ onReceive }: { onReceive: () => void }) {
  const links: { label: string; icon: IconName; href?: string; onClick?: () => void; primary?: boolean }[] = [
    { label: "Add money", icon: "plus", href: "/app/fund", primary: true },
    { label: "Send naira", icon: "bank", href: "/app/send" },
    { label: "Send crypto", icon: "arrowUpRight", href: "/app/send?to=crypto" },
    { label: "Receive", icon: "arrowDownLeft", onClick: onReceive },
    { label: "Pay invoice", icon: "file", href: "/app/pay/invoice" },
    { label: "Wallet", icon: "wallet", href: "/app/wallet" },
  ];
  return (
    <Card className="flex animate-rise flex-col gap-3 p-4 sm:p-5 [animation-delay:160ms]">
      <Title>Quick links</Title>
      <div className="grid flex-1 grid-cols-3 gap-2 xl:grid-cols-2">
        {links.map((l) => {
          const cls = cx(
            "group relative flex min-h-[92px] flex-col justify-between overflow-hidden rounded-[18px] p-3 text-left outline-none transition-[background,transform,box-shadow] duration-500 ease-[var(--ease-soft)] hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-lime/50",
            l.primary
              ? "bg-lime text-[#0b0b0b] shadow-[0_14px_34px_-16px_rgba(207,255,138,.7)]"
              : "bg-white/[.035] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)] hover:bg-white/[.07]",
          );
          const inner = (
            <>
              <span className="flex items-start justify-between">
                <span className={cx("grid size-9 place-items-center rounded-[12px]", l.primary ? "bg-[#0b0b0b]/10" : "bg-white/[.06] text-white/80 group-hover:text-lime")}>
                  <Icon name={l.icon} className="size-[18px]" strokeWidth={1.8} />
                </span>
                <Icon name="arrowUpRight" className={cx("size-3.5 opacity-0 transition-[opacity,transform] duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100", l.primary ? "text-[#0b0b0b]/60" : "text-white/40")} />
              </span>
              <span className={cx("text-[12.5px] font-medium", l.primary ? "text-[#0b0b0b]" : "text-white/85")}>{l.label}</span>
            </>
          );
          return l.href ? (
            <Link key={l.label} href={l.href} className={cls}>
              {inner}
            </Link>
          ) : (
            <button key={l.label} type="button" onClick={l.onClick} className={cls}>
              {inner}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

/* ---------- bank vs crypto ---------- */

function Split({ data }: { data: Insights }) {
  const parts = [
    { key: "bank", ...SERIES.bank, value: num(data.bank.usdc), amount: usdcText(num(data.bank.usdc)), count: data.bank.count, noun: data.bank.count === 1 ? "payout" : "payouts" },
    { key: "crypto", ...SERIES.crypto, value: num(data.crypto.usdc), amount: usdcText(num(data.crypto.usdc)), count: data.crypto.count, noun: data.crypto.count === 1 ? "send" : "sends" },
  ];
  return (
    <Card className="flex animate-rise flex-col gap-4 p-5 [animation-delay:180ms]">
      <Title>Bank vs crypto</Title>
      <SplitBar parts={parts} label="Share of USDC sent, bank payouts and crypto sends" />
      <ul className="flex flex-col gap-1">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2.5 rounded-[12px] px-1 py-1.5 text-[13px]">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} />
            <span className="text-white/80">{p.label}</span>
            <span className="text-white/40">
              {p.count} {p.noun}
            </span>
            <span className="ml-auto font-mono text-[12.5px] tabular-nums text-white/85">{p.amount}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto grid grid-cols-2 gap-2">
        <Mini label="Avg payout" value={data.bank.count ? nairaShort(data.bank.kobo / BigInt(data.bank.count)) : "—"} />
        <Mini label="Avg crypto send" value={data.crypto.count ? usdcText(num(data.crypto.usdc / BigInt(data.crypto.count))) : "—"} />
      </div>
    </Card>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-[14px] bg-white/[.03] px-3 py-2.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,.06)]">
      <p className="truncate font-mono text-[10px] uppercase tracking-[0.12em] text-white/40">{label}</p>
      <p className="mt-1 truncate text-[14px] text-white">{value}</p>
    </div>
  );
}

/* ---------- status ---------- */

function Status({ data }: { data: Insights }) {
  const { success, processing, failed } = data.status;
  const total = success + processing + failed;
  const rows = [
    { key: "success", ...STATUS.success, icon: "check" as IconName, value: success },
    { key: "processing", ...STATUS.processing, icon: "clock" as IconName, value: processing },
    { key: "failed", ...STATUS.failed, icon: "alert" as IconName, value: failed },
  ];
  return (
    <Card className="flex animate-rise flex-col gap-4 p-5 [animation-delay:220ms]">
      <Title right={<span className="font-mono text-[11px] tabular-nums text-white/40">{total} total</span>}>Status</Title>
      <p className="flex items-baseline gap-2">
        <span className="font-display text-[28px] leading-none tracking-[-0.03em] text-white">{total ? `${Math.round((success / total) * 100)}%` : "—"}</span>
        <span className="text-[12.5px] text-white/45">delivered</span>
      </p>
      <ThinBar parts={rows} label={rows.map((r) => `${r.label} ${r.value}`).join(", ")} />
      <ul className="flex flex-col gap-1">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2.5 px-1 py-1 text-[13px]">
            <span className="grid size-6 place-items-center rounded-full" style={{ background: `${r.color}22`, color: r.color }}>
              <Icon name={r.icon} className="size-3.5" strokeWidth={2.2} />
            </span>
            <span className="text-white/80">{r.label}</span>
            {r.key === "failed" && failed > 0 && (
              <Link href="/app/wallet" className="text-[12px] text-white/45 underline-offset-2 transition hover:text-lime hover:underline">
                Retry
              </Link>
            )}
            <span className="ml-auto font-mono text-[12.5px] tabular-nums text-white/85">{r.value}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ---------- rate trend ---------- */

function RateTrend({ range, className }: { range: RangeKey; className?: string }) {
  const history = useRateHistory();
  const rate = useRate();
  const [view, setView] = useState<View>("chart");
  const days = RANGES[range].days;
  const all = history.data ?? [];
  const lastT = all[all.length - 1]?.t ?? 0;
  const points = all.filter((p) => p.t >= lastT - days * 86_400_000).map((p) => ({ t: p.t, v: p.ngn }));
  const first = points[0]?.v;
  const last = points[points.length - 1]?.v;
  const pct = first && last ? ((last - first) / first) * 100 : null;
  const ngn = (n: number) => `₦${n.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <Card className={cx("flex animate-rise flex-col gap-3 p-5 [animation-delay:260ms]", className)}>
      <Title right={<ViewToggle value={view} onChange={setView} />}>{USDC.symbol} → NGN</Title>
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        {rate.data ? (
          <span className="font-display text-[22px] tracking-[-0.03em] text-white">{formatNgn(rate.data.rate)}</span>
        ) : (
          <Skeleton className="h-6 w-32 rounded-full" />
        )}
        {pct !== null && (
          <span className="inline-flex items-center gap-1 text-[12px] text-white/55">
            <Icon name="arrowUp" className={cx("size-3", pct < 0 && "rotate-180")} />
            {Math.abs(pct).toFixed(1)}% · {RANGES[range].label}
          </span>
        )}
      </div>
      {history.isLoading ? (
        <Skeleton className="h-[170px] w-full rounded-[14px]" />
      ) : history.isError || points.length < 2 ? (
        <div className="flex h-[170px] flex-col items-center justify-center gap-2">
          <p className="text-[12.5px] text-white/45">Trend unavailable</p>
          <Button size="sm" variant="secondary" icon="refresh" onClick={() => void history.refetch()}>
            Retry
          </Button>
        </div>
      ) : view === "table" ? (
        <ChartTable caption="Naira per USDC by day" head={["Day", "₦ per USDC"]} rows={[...points].reverse().map((p) => [day.format(p.t), ngn(p.v)])} />
      ) : (
        <LineChart
          points={points}
          color="#cfff8a"
          format={ngn}
          formatX={(t) => day.format(t)}
          label={`Naira per USDC over ${RANGES[range].label}: from ${ngn(first ?? 0)} to ${ngn(last ?? 0)}.`}
          height={136}
        />
      )}
    </Card>
  );
}

/* ---------- top recipients ---------- */

function TopRecipients({ data }: { data: Insights }) {
  const max = num(data.top[0]?.usdc ?? BigInt(0));
  return (
    <Card className="flex animate-rise flex-col gap-3 p-5 [animation-delay:200ms]">
      <Title right={<Legend items={[SERIES.bank, SERIES.crypto].map((s) => ({ label: s.label, color: s.color }))} />}>Top recipients</Title>
      {data.top.length === 0 ? (
        <Empty icon="user">No one yet</Empty>
      ) : (
        <ol className="flex flex-col gap-3.5">
          {data.top.map((r, i) => {
            const color = r.kind === "naira" ? SERIES.bank.color : SERIES.crypto.color;
            return (
              <li key={r.key} className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[.06] font-mono text-[11px] text-white/60">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 truncate text-[13px] text-white/90">{r.to.startsWith("0x") ? `${r.to.slice(0, 6)}…${r.to.slice(-4)}` : r.to}</span>
                    <span className="min-w-0 truncate text-[11px] text-white/40">
                      {r.kind === "naira" ? r.detail.split("·")[0]?.trim() : "Wallet"} · {r.count}×
                    </span>
                    <span className="ml-auto shrink-0 font-mono text-[12px] tabular-nums text-white/85">{auto(num(r.usdc))}</span>
                  </span>
                  <span className="mt-2 flex">
                    <RankBar value={num(r.usdc)} max={max} color={color} />
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

/* ---------- highlights ---------- */

function Highlights({ data }: { data: Insights }) {
  const largest = data.largest;
  const items: { label: string; icon: IconName; value: string; sub: string }[] = [
    {
      label: "Largest",
      icon: "trophy",
      value: largest ? usdcText(num(BigInt(largest.usdc))) : "—",
      sub: largest ? (largest.to.startsWith("0x") ? `${largest.to.slice(0, 6)}…${largest.to.slice(-4)}` : largest.to) : "No sends yet",
    },
    { label: "Average", icon: "scale", value: data.average ? usdcText(num(data.average)) : "—", sub: "per send" },
    { label: "Top bank", icon: "bank", value: data.favouriteBank?.name ?? "—", sub: data.favouriteBank ? `${data.favouriteBank.count}× used` : "No payouts yet" },
    {
      label: "Busiest day",
      icon: "clock",
      value: data.busiestWeekday ? WEEKDAYS[data.busiestWeekday.day]! : "—",
      sub: data.busiestWeekday ? `${data.busiestWeekday.count} ${data.busiestWeekday.count === 1 ? "send" : "sends"}` : "No sends yet",
    },
  ];
  return (
    <Card className="flex animate-rise flex-col gap-3 p-5 [animation-delay:240ms]">
      <Title>Highlights</Title>
      <div className="grid flex-1 grid-cols-2 gap-2">
        {items.map((it) => (
          <div key={it.label} className="flex min-w-0 flex-col gap-2 rounded-[16px] bg-white/[.03] p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,.06)]">
            <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/40">
              <Icon name={it.icon} className="size-3.5 text-lime/80" />
              {it.label}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[14px] text-white">{it.value}</span>
              <span className="block truncate text-[11.5px] text-white/40">{it.sub}</span>
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
