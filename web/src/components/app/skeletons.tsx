/**
 * Loading skeletons that mirror each page's real layout (same grids, cards, field
 * heights, table columns and timeline), so content drops into place without a jump.
 * All blocks share one page-wide shimmer from <Skeleton />.
 */
import type { CSSProperties, ReactNode } from "react";
import { Card, Skeleton } from "../ui/primitives";
import { cx } from "../ui/cx";
import sk from "../ui/skeleton.module.css";

/* ---------- building blocks ---------- */

/** A line of text. */
const Line = ({ className }: { className: string }) => <Skeleton className={cx("rounded-full", className)} />;
/** An icon tile, button or input. */
const Box = ({ className }: { className: string }) => <Skeleton className={className} />;

/** Fades a section in after `delay` ms so the page assembles top to bottom. */
function Enter({ delay = 0, className, children }: { delay?: number; className?: string; children: ReactNode }) {
  return (
    <div className={cx(sk.enter, className)} style={{ "--sk-delay": `${delay}ms` } as CSSProperties}>
      {children}
    </div>
  );
}

function Loading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

function HeaderSkeleton({ actions = 0, badge = false, lede = true }: { actions?: number; badge?: boolean; lede?: boolean }) {
  return (
    <Enter className="flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0 max-w-[680px] flex-1">
        <Line className="h-2.5 w-20" />
        <Line className="mt-3.5 h-7 w-52" />
        {lede && <Line className="mt-3.5 h-3.5 w-[min(500px,92%)]" />}
      </div>
      {actions > 0 && (
        <div className="flex gap-2">
          {Array.from({ length: actions }, (_, i) => (
            <Box key={i} className={cx("h-11 rounded-[15px]", i === actions - 1 ? "w-40" : "w-36")} />
          ))}
        </div>
      )}
      {badge && <Line className="h-6 w-28" />}
    </Enter>
  );
}

function CardHeaderSkeleton({ badge = false, titleWidth = "w-36" }: { badge?: boolean; titleWidth?: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <Line className="h-2.5 w-16" />
        <Line className={cx("mt-3 h-4", titleWidth)} />
      </div>
      {badge && <Line className="h-6 w-28" />}
    </div>
  );
}

function FieldSkeleton({ input = "h-12 rounded-[15px]", label = "w-28", hint }: { input?: string; label?: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Line className={cx("h-3", label)} />
      <Box className={cx("w-full", input)} />
      {hint && <Line className={cx("h-2.5", hint)} />}
    </div>
  );
}

function SegmentedSkeleton({ widths }: { widths: string[] }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-[15px] p-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
      {widths.map((w, i) => (
        <Box key={i} className={cx("h-9 rounded-[11px]", w)} />
      ))}
    </div>
  );
}

/* ================================================================
   Pieces reused inside screens while their data loads
   ================================================================ */

const ROW_WIDTHS = [
  ["w-24", "w-14", "w-24", "w-32", "w-24", "w-16"],
  ["w-28", "w-12", "w-20", "w-28", "w-20", "w-14"],
  ["w-24", "w-16", "w-24", "w-24", "w-24", "w-16"],
  ["w-20", "w-14", "w-28", "w-32", "w-20", "w-12"],
  ["w-24", "w-12", "w-20", "w-28", "w-24", "w-16"],
];

/** "Your payments" table rows: same columns as the real table on desktop, cards on mobile. */
export function PaymentRowsSkeleton({ rows = 4 }: { rows?: number }) {
  const list = Array.from({ length: rows }, (_, i) => ROW_WIDTHS[i % ROW_WIDTHS.length]);
  return (
    <>
      <div className="hidden md:block">
        <div className="grid grid-cols-[1.25fr_.9fr_1fr_1.25fr_.95fr_.8fr_20px] items-center gap-3 border-b border-white/[.06] py-3.5 pl-6 pr-6">
          {["w-14", "w-9", "w-12", "w-14", "w-10", "w-14"].map((w, i) => (
            <Line key={i} className={cx("h-2", w)} />
          ))}
          <span />
        </div>
        <div className="divide-y divide-white/[.05]">
          {list.map((w, i) => (
            <div key={i} className="grid grid-cols-[1.25fr_.9fr_1fr_1.25fr_.95fr_.8fr_20px] items-center gap-3 py-4 pl-6 pr-6">
              <div>
                <Line className={cx("h-3", w[0])} />
                <Line className="mt-2 h-2.5 w-24 opacity-70" />
              </div>
              <div className="flex items-center gap-2">
                <Box className="size-4 rounded-[5px]" />
                <Line className={cx("h-3", w[1])} />
              </div>
              <div>
                <Line className={cx("h-3", w[2])} />
                <Line className="mt-2 h-2.5 w-16 opacity-70" />
              </div>
              <Line className={cx("h-3", w[3])} />
              <Line className={cx("h-6", w[4])} />
              <Line className={cx("h-3", w[5])} />
              <Box className="size-4 rounded-[5px]" />
            </div>
          ))}
        </div>
      </div>
      <div className="divide-y divide-white/[.05] md:hidden">
        {list.map((w, i) => (
          <div key={i} className="flex flex-col gap-3 px-5 py-4">
            <div className="flex items-center justify-between">
              <Line className={cx("h-3", w[0])} />
              <Line className={cx("h-6", w[4])} />
            </div>
            <div className="flex items-end justify-between">
              <div>
                <Line className="h-3.5 w-28" />
                <Line className="mt-2 h-2.5 w-36 opacity-70" />
              </div>
              <Line className="h-3 w-16" />
            </div>
            <Line className={cx("h-3", w[3])} />
          </div>
        ))}
      </div>
    </>
  );
}

/** "Needs your attention" rows. */
export function AttentionRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="mt-4 grid gap-1">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 p-2.5">
          <Box className="size-9 shrink-0 rounded-[11px]" />
          <div className="min-w-0 flex-1">
            <Line className={cx("h-3", ["w-28", "w-32", "w-24"][i % 3])} />
            <Line className={cx("mt-2 h-2.5 opacity-70", ["w-44", "w-40", "w-48"][i % 3])} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** One "Your payouts" job card on the operator page. */
export function JobCardSkeleton() {
  return (
    <div className="rounded-[22px] p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)] sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Line className="h-2.5 w-24" />
          <Line className="mt-3 h-5 w-48" />
          <Line className="mt-3 h-3 w-32" />
          <Line className="mt-2 h-2.5 w-24 opacity-70" />
        </div>
        <div className="flex flex-col items-end gap-2">
          <Line className="h-6 w-24" />
          <Line className="h-3 w-16" />
        </div>
      </div>
      <div className="mt-4 grid gap-2">
        {["w-28", "w-32", "w-24"].map((w, i) => (
          <div key={i} className="flex items-center gap-3 rounded-[16px] bg-black/30 p-3">
            <Box className="size-8 shrink-0 rounded-[11px]" />
            <div className="flex-1">
              <Line className={cx("h-3", w)} />
              <Line className="mt-2 h-2.5 w-40 opacity-70" />
            </div>
            <Box className="h-9 w-32 rounded-[12px]" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Rows in "Payments waiting for an operator". */
export function OpenRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-wrap items-center gap-4 rounded-[20px] p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,.06)]">
          <div className="min-w-[150px] flex-1">
            <Line className="h-2.5 w-24" />
            <Line className={cx("mt-2.5 h-4", ["w-36", "w-32", "w-40"][i % 3])} />
            <Line className="mt-2 h-2.5 w-44 opacity-70" />
          </div>
          <div className="min-w-[140px]">
            <Line className="h-3 w-32" />
            <Line className="mt-2 h-3 w-16" />
          </div>
          <Box className="h-9 w-32 rounded-[12px]" />
        </div>
      ))}
    </div>
  );
}

/** AI spending-limit rows on Settings. */
export function MandateRowsSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="grid gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="rounded-[20px] p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Box className="size-10 rounded-[13px]" />
              <div>
                <Line className="h-3 w-32" />
                <Line className="mt-2 h-2.5 w-28 opacity-70" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Line className="h-6 w-12" />
              <Box className="h-9 w-20 rounded-[12px]" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="rounded-[14px] bg-black/30 p-2.5">
                <Line className="h-2 w-14" />
                <Line className="mt-2 h-3 w-16" />
              </div>
            ))}
          </div>
          <Line className="mt-3 h-2.5 w-52 opacity-70" />
        </div>
      ))}
    </div>
  );
}

/** "What the AI found" while the invoice is being read. */
export function ProposalSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Reading the invoice…</span>
      <Card className="p-5 sm:p-6">
        <CardHeaderSkeleton badge titleWidth="w-40" />
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FieldSkeleton label="w-40" />
          </div>
          <FieldSkeleton label="w-12" />
          <FieldSkeleton label="w-28" />
          <FieldSkeleton label="w-24" />
          <FieldSkeleton label="w-16" />
          <div className="sm:col-span-2">
            <FieldSkeleton label="w-16" />
          </div>
        </div>
      </Card>
      <Card className="p-5 sm:p-6">
        <CardHeaderSkeleton badge titleWidth="w-32" />
        <div className="mt-4">
          <FieldSkeleton label="w-32" hint="w-64" />
        </div>
        <div className="mt-4 divide-y divide-white/[.06]">
          {["w-48", "w-44", "w-36", "w-40", "w-44", "w-36", "w-52"].map((w, i) => (
            <div key={i} className="flex items-start gap-3.5 py-3">
              <Box className="size-7 shrink-0 rounded-[10px]" />
              <div className="flex-1">
                <Line className={cx("h-3", w)} />
                <Line className="mt-2 h-2.5 w-56 max-w-full opacity-70" />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ================================================================
   Whole-page skeletons
   ================================================================ */

/** The wallet's balance card. */
function BalanceCardSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cx("rounded-[28px] bg-white/[.025] shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]", compact ? "p-5 sm:p-6" : "p-6 sm:p-8")}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Box className="size-8 rounded-[10px]" />
          <Line className="h-3 w-24" />
        </div>
        <Box className="size-9 rounded-full" />
      </div>
      <Box className={cx("h-12 w-56 rounded-[14px]", compact ? "mt-6" : "mt-9")} />
      <Line className="mt-4 h-3.5 w-36" />
      <div className={cx("flex items-center justify-between", compact ? "mt-6" : "mt-10")}>
        <Box className="h-9 w-36 rounded-full" />
        <Line className="h-2.5 w-24 opacity-70" />
      </div>
    </div>
  );
}

function ActionRowSkeleton() {
  return (
    <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex flex-col items-center gap-2 py-3">
          <Box className="size-12 rounded-[16px]" />
          <Line className="h-2.5 w-12 sm:w-16" />
        </div>
      ))}
    </div>
  );
}

function ActivityRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="grid gap-0.5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 p-2.5">
          <Box className="size-10 shrink-0 rounded-[13px]" />
          <div className="flex-1">
            <Line className={cx("h-3.5", ["w-40", "w-32", "w-44", "w-36"][i % 4])} />
            <Line className="mt-2 h-2.5 w-28 opacity-70" />
          </div>
          <div className="flex flex-col items-end">
            <Line className="h-3.5 w-20" />
            <Line className="mt-2 h-4 w-14" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function HomeSkeleton() {
  const card = (title: string, body: ReactNode, delay: number, className?: string) => (
    <Enter delay={delay} className={className}>
      <Card className="flex h-full flex-col gap-4 p-5">
        <Line className={cx("h-4", title)} />
        {body}
      </Card>
    </Enter>
  );
  const rows = (n: number) => (
    <div className="grid gap-3">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Box className="size-6 rounded-full" />
          <Line className="h-3 w-24" />
          <Line className="ml-auto h-3 w-12" />
        </div>
      ))}
    </div>
  );
  return (
    <Loading label="Loading home…">
      <div className="flex flex-col gap-5">
        <Enter className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Line className="h-2.5 w-20" />
            <Line className="mt-3 h-7 w-48" />
          </div>
          <Box className="h-11 w-[168px] rounded-[15px]" />
        </Enter>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Enter key={i} delay={40 + i * 40}>
              <Card className="flex flex-col gap-3 p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <Line className="h-2.5 w-16" />
                  <Box className="size-8 rounded-[11px]" />
                </div>
                <Line className="h-6 w-28" />
                <Line className="h-3 w-20" />
                <Box className="h-8 w-full rounded-[8px]" />
              </Card>
            </Enter>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Enter delay={120} className="xl:col-span-2">
            <Card className="flex flex-col gap-5 p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Line className="h-2.5 w-20" />
                  <Line className="mt-3 h-10 w-44" />
                  <Line className="mt-3 h-3 w-36" />
                </div>
                <Box className="h-10 w-[130px] rounded-[13px]" />
              </div>
              <div className="flex h-[226px] items-end gap-[3%] pl-10">
                {[38, 62, 30, 80, 54, 92, 46, 70, 26, 58, 84, 40].map((h, i) => (
                  <Skeleton key={i} className="w-full rounded-b-none rounded-t-[4px]" style={{ height: `${h}%` }} />
                ))}
              </div>
            </Card>
          </Enter>
          <Enter delay={160}>
            <Card className="flex h-full flex-col gap-3 p-4 sm:p-5">
              <Line className="h-4 w-24" />
              <div className="grid flex-1 grid-cols-3 gap-2 xl:grid-cols-2">
                {Array.from({ length: 6 }, (_, i) => (
                  <Box key={i} className="h-[92px] rounded-[18px]" />
                ))}
              </div>
            </Card>
          </Enter>
        </div>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {card("w-28", <><Box className="h-7 w-full rounded-[4px]" />{rows(2)}</>, 180)}
          {card("w-16", <><Box className="h-2 w-full rounded-full" />{rows(3)}</>, 220)}
          {card("w-32", <Box className="h-[190px] w-full rounded-[14px]" />, 260, "md:col-span-2 xl:col-span-1")}
        </div>
      </div>
    </Loading>
  );
}

export function WalletSkeleton() {
  return (
    <Loading label="Loading wallet…">
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-5">
          <Enter>
            <BalanceCardSkeleton />
          </Enter>
          <Enter delay={60}>
            <ActionRowSkeleton />
          </Enter>
          <Enter delay={120}>
            <Card className="p-3 sm:p-4">
              <Line className="mx-2 mb-4 mt-1 h-4 w-20" />
              <ActivityRowsSkeleton rows={5} />
            </Card>
          </Enter>
        </div>
        <div className="flex flex-col gap-5">
          <Enter delay={80}>
            <Card className="p-5">
              <Line className="h-4 w-16" />
              {[0, 1].map((i) => (
                <div key={i} className="mt-4 flex items-center gap-3">
                  <Box className="size-10 rounded-full" />
                  <div className="flex-1">
                    <Line className="h-3.5 w-16" />
                    <Line className="mt-2 h-2.5 w-20 opacity-70" />
                  </div>
                  <Line className="h-3.5 w-16" />
                </div>
              ))}
            </Card>
          </Enter>
          <Enter delay={140}>
            <Card className="p-5">
              <Line className="h-4 w-12" />
              <Box className="mt-3 h-8 w-44 rounded-[10px]" />
              <Box className="mt-4 h-[104px] w-full rounded-[16px]" />
            </Card>
          </Enter>
        </div>
      </div>
    </Loading>
  );
}

export function SendSkeleton() {
  return (
    <Loading label="Loading send…">
      <div className="mx-auto flex w-full max-w-[580px] flex-col gap-5">
        <HeaderSkeleton lede={false} />
        <Enter delay={40}>
          <SegmentedSkeleton widths={["flex-1", "flex-1"]} />
        </Enter>
        <Enter delay={90}>
          <Card className="flex flex-col gap-5 p-5 sm:p-6">
            <FieldSkeleton input="h-14 rounded-[17px]" label="w-12" />
            <FieldSkeleton input="h-14 rounded-[17px]" label="w-28" />
            <FieldSkeleton input="h-14 rounded-[17px]" label="w-16" />
            <Box className="mt-1 h-[54px] w-full rounded-[18px]" />
          </Card>
        </Enter>
      </div>
    </Loading>
  );
}

export function FundSkeleton() {
  return (
    <Loading label="Loading…">
      <div className="mx-auto flex w-full max-w-[580px] flex-col gap-5">
        <HeaderSkeleton lede={false} />
        <Enter delay={60}>
          <Card className="flex flex-col gap-5 p-5 sm:p-6">
            <FieldSkeleton input="h-14 rounded-[17px]" label="w-16" />
            <div className="-mt-2 flex gap-1.5">
              {[0, 1, 2, 3].map((i) => (
                <Box key={i} className="h-7 w-12 rounded-full" />
              ))}
            </div>
            <Box className="h-[132px] w-full rounded-[16px]" />
            <FieldSkeleton input="h-12 rounded-[15px]" label="w-28" />
            <Box className="h-[54px] w-full rounded-[18px]" />
          </Card>
        </Enter>
      </div>
    </Loading>
  );
}

export function InvoiceSkeleton() {
  return (
    <Loading label="Loading invoice payments…">
      <HeaderSkeleton lede={false} />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
        <Enter delay={60}>
          <Card className="p-5 sm:p-6">
            <CardHeaderSkeleton titleWidth="w-36" />
            <div className="mb-4 mt-5 flex flex-wrap gap-2">
              {["w-40", "w-36", "w-36"].map((w, i) => (
                <Box key={i} className={cx("h-9 rounded-[12px]", w)} />
              ))}
            </div>
            <div className="flex items-center justify-between">
              <Line className="h-3 w-24" />
              <Line className="h-2.5 w-20 opacity-70" />
            </div>
            <Box className="mt-2 h-[300px] w-full rounded-[15px]" />
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <Line className="h-2.5 w-60 max-w-full opacity-70" />
              <Box className="h-11 w-36 rounded-[15px]" />
            </div>
          </Card>
        </Enter>
        <Enter delay={120}>
          <Card className="grid min-h-[320px] place-items-center p-8">
            <div className="flex flex-col items-center gap-3">
              <Box className="size-14 rounded-[18px]" />
              <Line className="mt-2 h-4 w-40" />
              <Line className="h-2.5 w-64 opacity-70" />
              <Line className="h-2.5 w-52 opacity-70" />
            </div>
          </Card>
        </Enter>
      </div>
    </Loading>
  );
}

function StatTileSkeleton({ label = "w-20" }: { label?: string }) {
  return (
    <Card className="flex flex-col gap-5 p-5">
      <div className="flex items-center justify-between">
        <Line className={cx("h-2.5", label)} />
        <Box className="size-9 rounded-[12px]" />
      </div>
      <div>
        <Line className="h-7 w-32" />
        <Line className="mt-2 h-2.5 w-36 opacity-70" />
      </div>
    </Card>
  );
}

export function OperatorSkeleton() {
  return (
    <Loading label="Loading the operator page…">
      <HeaderSkeleton badge />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {["w-20", "w-14", "w-12"].map((w, i) => (
          <Enter key={i} delay={60 + i * 40}>
            <StatTileSkeleton label={w} />
          </Enter>
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <Enter delay={180}>
            <Card className="p-5 sm:p-6">
              <CardHeaderSkeleton badge titleWidth="w-32" />
              <div className="mt-4">
                <JobCardSkeleton />
              </div>
            </Card>
          </Enter>
          <Enter delay={240}>
            <Card className="p-5 sm:p-6">
              <CardHeaderSkeleton titleWidth="w-64" />
              <div className="mt-4">
                <OpenRowsSkeleton />
              </div>
            </Card>
          </Enter>
        </div>
        <div className="flex flex-col gap-6">
          <Enter delay={200}>
            <Card className="p-5">
              <CardHeaderSkeleton titleWidth="w-28" />
              <div className="mt-4">
                <SegmentedSkeleton widths={["w-14", "w-20"]} />
              </div>
              <div className="mt-5 flex flex-col gap-4">
                <FieldSkeleton label="w-24" input="h-14 rounded-[17px]" hint="w-40" />
                <Box className="h-11 w-full rounded-[15px]" />
              </div>
            </Card>
          </Enter>
          <Enter delay={260}>
            <Card className="p-5">
              <CardHeaderSkeleton titleWidth="w-16" />
              <div className="mt-3 grid grid-cols-2 gap-3">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="rounded-[16px] p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,.06)]">
                    <Line className="h-2 w-16" />
                    <Line className="mt-2 h-3.5 w-20" />
                  </div>
                ))}
              </div>
            </Card>
          </Enter>
          <Enter delay={300}>
            <Card className="flex items-center gap-3 p-5">
              <Box className="size-10 rounded-[13px]" />
              <div className="flex-1">
                <Line className="h-3 w-32" />
                <Line className="mt-2 h-2.5 w-48 opacity-70" />
              </div>
              <Box className="size-4 rounded-[5px]" />
            </Card>
          </Enter>
        </div>
      </div>
    </Loading>
  );
}

export function SettingsSkeleton() {
  return (
    <Loading label="Loading settings…">
      <HeaderSkeleton />
      <Enter delay={60}>
        <Card className="flex flex-wrap items-center justify-between gap-5 p-5 sm:p-6">
          <div>
            <CardHeaderSkeleton titleWidth="w-44" />
            <Line className="mt-3 h-2.5 w-80 max-w-full opacity-70" />
          </div>
          <SegmentedSkeleton widths={["w-28", "w-32"]} />
        </Card>
      </Enter>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <Enter delay={120}>
          <Card className="p-5 sm:p-6">
            <CardHeaderSkeleton badge titleWidth="w-48" />
            <div className="mt-5 flex flex-col gap-5">
              <FieldSkeleton label="w-44" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FieldSkeleton label="w-32" input="h-14 rounded-[17px]" />
                <FieldSkeleton label="w-24" input="h-14 rounded-[17px]" />
              </div>
              <FieldSkeleton label="w-40" input="h-14 rounded-[18px]" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FieldSkeleton label="w-16" hint="w-32" />
                <FieldSkeleton label="w-32" input="h-14 rounded-[17px]" hint="w-44" />
              </div>
              <Box className="h-11 w-36 rounded-[15px]" />
            </div>
          </Card>
        </Enter>
        <Enter delay={180}>
          <Card className="p-5 sm:p-6">
            <CardHeaderSkeleton titleWidth="w-36" />
            <div className="mt-4">
              <MandateRowsSkeleton />
            </div>
          </Card>
        </Enter>
      </div>
      <Enter delay={240}>
        <Card className="p-5 sm:p-6">
          <CardHeaderSkeleton badge titleWidth="w-36" />
          <Line className="mb-6 mt-3 h-2.5 w-[min(560px,90%)] opacity-70" />
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
              <FieldSkeleton label="w-12" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FieldSkeleton label="w-10" />
                <FieldSkeleton label="w-28" />
              </div>
              <Line className="h-2.5 w-72 max-w-full opacity-70" />
              <Box className="h-11 w-40 rounded-[15px]" />
            </div>
            <div className="grid gap-2">
              {["w-32", "w-28", "w-36"].map((w, i) => (
                <div key={i} className="flex items-center gap-3 rounded-[18px] p-3.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
                  <Box className="size-10 rounded-[13px]" />
                  <div className="flex-1">
                    <Line className={cx("h-3", w)} />
                    <Line className="mt-2 h-2.5 w-24 opacity-70" />
                  </div>
                  <Box className="h-9 w-20 rounded-[12px]" />
                </div>
              ))}
            </div>
          </div>
        </Card>
      </Enter>
    </Loading>
  );
}

export function PaymentSkeleton() {
  return (
    <Loading label="Loading this payment…">
      <Enter>
        <Card className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <Line className="h-2.5 w-16" />
              <div className="mt-4 flex items-end gap-2">
                <Box className="h-12 w-52 rounded-[12px]" />
                <Line className="h-3.5 w-12" />
              </div>
              <Line className="mt-4 h-3.5 w-64" />
              <div className="mt-5 flex flex-wrap gap-2">
                <Line className="h-6 w-28" />
                <Line className="h-6 w-28" />
                <Line className="h-6 w-24" />
              </div>
            </div>
            <Box className="h-11 w-44 rounded-[15px]" />
          </div>
          <div className="mt-6 flex items-center gap-2.5 border-t border-white/[.07] pt-5">
            <Box className="size-4 rounded-full" />
            <Line className="h-3 w-[min(420px,80%)]" />
          </div>
        </Card>
      </Enter>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,.95fr)]">
        <Enter delay={80}>
          <Card className="p-6">
            <CardHeaderSkeleton titleWidth="w-52" />
            <div className="relative mt-5 grid gap-1">
              <span aria-hidden="true" className="absolute bottom-6 left-[21px] top-6 w-[2px] rounded-full bg-white/[.06]" />
              {["w-36", "w-44", "w-52", "w-48", "w-32", "w-28"].map((w, i) => (
                <div key={i} className="relative grid grid-cols-[44px_minmax(0,1fr)] gap-4 py-2.5">
                  <Box className="size-11 rounded-[15px]" />
                  <div className="pt-1">
                    <Line className={cx("h-3.5", w)} />
                    <Line className="mt-2.5 h-2.5 w-56 max-w-full opacity-70" />
                    <Line className="mt-2 h-2 w-24 opacity-50" />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </Enter>
        <div className="flex flex-col gap-6">
          <Enter delay={140}>
            <Card className="p-6">
              <CardHeaderSkeleton badge titleWidth="w-36" />
              <div className="mt-4">
                {["w-16", "w-14", "w-24", "w-8", "w-14", "w-16", "w-16", "w-28"].map((w, i) => (
                  <div key={i} className="flex items-center justify-between gap-4 border-b border-white/[.06] py-3 last:border-0">
                    <Line className={cx("h-2.5", w)} />
                    <Line className={cx("h-3", i === 0 ? "w-36" : "w-28")} />
                  </div>
                ))}
              </div>
            </Card>
          </Enter>
          <Enter delay={200}>
            <Card className="p-6">
              <CardHeaderSkeleton badge titleWidth="w-36" />
              <div className="mt-4 grid grid-cols-2 gap-3 rounded-[18px] p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,.06)]">
                {[0, 1, 2].map((k) => (
                  <div key={k} className="contents">
                    <Line className="h-2.5 w-20" />
                    <Line className="ml-auto h-3 w-28" />
                  </div>
                ))}
              </div>
              <div className="mt-2 divide-y divide-white/[.06]">
                {["w-40", "w-32", "w-28", "w-32", "w-40", "w-36", "w-28", "w-40"].map((w, i) => (
                  <div key={i} className="flex items-start gap-3.5 py-3">
                    <Box className="size-7 shrink-0 rounded-[10px]" />
                    <div className="flex-1">
                      <Line className={cx("h-3", w)} />
                      <Line className="mt-2 h-2.5 w-36 opacity-70" />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </Enter>
        </div>
      </div>
    </Loading>
  );
}

/** The skeleton that matches a given app route. */
export function RouteSkeleton({ pathname }: { pathname: string | null }) {
  if (pathname?.startsWith("/app/intents/")) return <PaymentSkeleton />;
  switch (pathname) {
    case "/app/send":
      return <SendSkeleton />;
    case "/app/fund":
      return <FundSkeleton />;
    case "/app/wallet":
      return <WalletSkeleton />;
    case "/app/pay/invoice":
      return <InvoiceSkeleton />;
    case "/app/operator":
      return <OperatorSkeleton />;
    case "/app/settings":
      return <SettingsSkeleton />;
    default:
      return <HomeSkeleton />;
  }
}
