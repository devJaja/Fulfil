"use client";

/**
 * Small, dependency-free charts for Home. Marks follow one spec: 2px lines, bars at most
 * 24px wide with a 4px rounded data end (square at the baseline), a 2px gap between
 * touching fills, a 2px surface ring on dots, hairline grid. Text always uses the text
 * colours; the coloured mark beside it carries identity.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../ui/cx";

/** Bank payouts and crypto sends: checked for colour-blind separation and contrast on the dark card. */
export const SERIES = {
  bank: { label: "Bank", color: "#74b236" },
  crypto: { label: "Crypto", color: "#338ced" },
} as const;

/** Status colours: only ever used for status, and always beside an icon and a word. */
export const STATUS = {
  success: { label: "Delivered", color: "#0aac23" },
  processing: { label: "Processing", color: "#fbb315" },
  failed: { label: "Failed", color: "#dc3c3d" },
} as const;

/** Text inside a coloured fill (all of ours read best in near-black). */
const FILL_INK = "#0b0b0b";
/** Approximates the card surface, for the ring around dots. */
const SURFACE = "#0e0f0e";
const GRID = "rgba(255,255,255,.07)";
const BASELINE = "rgba(255,255,255,.16)";
const TICK = "rgba(255,255,255,.42)";

/* ---------- helpers ---------- */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const compactFmt = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const fullFmt = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
/** In full under 10,000, compact above it; one style per axis. */
export const axisFormat = (ticks: number[]) => {
  const big = Math.max(...ticks.map(Math.abs)) >= 10_000;
  return (n: number) => (big ? compactFmt.format(n) : fullFmt.format(n));
};

function niceStep(span: number, count: number) {
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
}

/** 0 → a clean top, in `count` or so steps. */
export function zeroTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0];
  const step = niceStep(max, count);
  const top = Math.ceil(max / step - 1e-9) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => +(i * step).toFixed(10));
}

/** Clean ticks around [min, max]; not anchored at zero (for a rate). */
export function rangeTicks(min: number, max: number, count = 3): number[] {
  if (min === max) {
    const pad = Math.abs(min) * 0.01 || 1;
    min -= pad;
    max += pad;
  }
  const step = niceStep(max - min, count);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => +(lo + i * step).toFixed(10));
}

/** A path for a bar whose top corners are rounded (the data end) and whose base is square. */
function topRounded(x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h));
  return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
}

/** Stacks non-zero values up from `base`; each segment above the first gives up 2px to the gap. */
function stack(values: number[], height: (v: number) => number, base: number) {
  const out: { s: number; top: number; h: number }[] = [];
  let cursor = base;
  for (let s = 0; s < values.length; s++) {
    const v = values[s] ?? 0;
    if (v <= 0) continue;
    const h = height(v);
    const top = cursor - h;
    out.push({ s, top, h: Math.max(1, h - (out.length ? 2 : 0)) });
    cursor = top;
  }
  return out;
}

/** Arrow keys move the active mark; focus starts on the most recent one. */
function useKeyNav(n: number, active: number | null, setActive: (i: number | null) => void) {
  return {
    tabIndex: 0,
    onFocus: () => active === null && setActive(n - 1),
    onBlur: () => setActive(null),
    onKeyDown: (e: KeyboardEvent) => {
      const i = active ?? n - 1;
      const next = e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowRight" ? i + 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
      if (next === null) return;
      e.preventDefault();
      setActive(Math.max(0, Math.min(n - 1, next)));
    },
  };
}

/* ---------- tooltip & legend ---------- */

export function Tooltip({ x, y, width, title, rows }: { x: number; y: number; width: number; title: ReactNode; rows: { color?: string; value: ReactNode; label: ReactNode }[] }) {
  const half = 78;
  const left = Math.max(half, Math.min(width - half, x));
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute z-20 min-w-[140px] -translate-x-1/2 -translate-y-full animate-fade-in rounded-[12px] bg-[#161816]/95 px-3 py-2.5 shadow-[0_12px_30px_-12px_rgba(0,0,0,.8),inset_0_0_0_1px_rgba(255,255,255,.1)] backdrop-blur"
      style={{ left, top: Math.max(0, y) }}
    >
      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-white/45">{title}</p>
      <ul className="grid gap-1">
        {rows.map((r, i) => (
          <li key={i} className="flex items-center gap-2 whitespace-nowrap">
            {r.color && <span aria-hidden="true" className="h-[2px] w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />}
            <span className="text-[12.5px] font-semibold tabular-nums text-white">{r.value}</span>
            <span className="text-[11.5px] text-white/50">{r.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Legend({ items, className }: { items: { label: ReactNode; color: string; shape?: "rect" | "line"; extra?: ReactNode }[]; className?: string }) {
  return (
    <ul className={cx("flex flex-wrap items-center gap-x-4 gap-y-1.5", className)}>
      {items.map((it, i) => (
        <li key={i} className="flex items-center gap-1.5 text-[12px] text-white/60">
          <span aria-hidden="true" className={cx("shrink-0", it.shape === "line" ? "h-[2px] w-3 rounded-full" : "size-2.5 rounded-[3px]")} style={{ background: it.color }} />
          {it.label}
          {it.extra && <span className="tabular-nums text-white/40">{it.extra}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The table twin of a chart: every value, no hover needed. */
export function ChartTable({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="max-h-[248px] overflow-auto rounded-[14px] shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
      <table className="w-full text-left text-[12.5px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-[#121412]">
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={cx("px-3 py-2 font-mono text-[10px] font-normal uppercase tracking-[0.12em] text-white/45", i > 0 && "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-white/[.05]">
              {r.map((c, j) => (
                <td key={j} className={cx("px-3 py-1.5 tabular-nums", j === 0 ? "text-white/60" : "text-right text-white/85")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- sparkline ---------- */

/** Trend glyph for a stat tile: muted line, the latest point in the accent. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const W = 120;
  const H = 32;
  const max = Math.max(...values, 0);
  const pts = values.map((v, i) => [values.length > 1 ? (i / (values.length - 1)) * W : W, max > 0 ? H - 3 - (v / max) * (H - 6) : H - 3] as const);
  const last = pts[pts.length - 1];
  if (!last) return null;
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join("");
  return (
    <div aria-hidden="true" className={cx("relative h-8", className)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <path d={d} fill="none" stroke="rgba(255,255,255,.28)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span
        className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime shadow-[0_0_0_2px_#0e0f0e]"
        style={{ left: `${(last[0] / W) * 100}%`, top: `${(last[1] / H) * 100}%` }}
      />
    </div>
  );
}

/* ---------- stacked columns ---------- */

export interface ColumnDatum {
  /** Tooltip title, e.g. "Mon, Dec 8". */
  title: string;
  /** Axis label, e.g. "Dec 8". */
  short: string;
  /** One value per series, in series order (bottom first). */
  values: number[];
}

export function StackedColumns({
  data,
  series,
  format,
  label,
  height = 190,
}: {
  data: ColumnDatum[];
  series: { label: string; color: string }[];
  format: (n: number) => string;
  label: string;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const keys = useKeyNav(data.length, active, setActive);

  const totals = data.map((d) => d.values.reduce((a, b) => a + b, 0));
  const ticks = zeroTicks(Math.max(...totals, 0));
  const top = ticks[ticks.length - 1] || 1;
  const fmt = axisFormat(ticks);
  const padL = Math.max(...ticks.map((t) => fmt(t).length)) * 6.4 + 12;
  const padT = 10;
  const axisH = 26;
  const plotW = Math.max(0, width - padL - 2);
  const band = data.length ? plotW / data.length : 0;
  const barW = Math.max(2, Math.min(24, band * 0.62));
  const y = (v: number) => padT + height - (v / top) * height;
  const colX = (i: number) => padL + i * band + band / 2;

  const maxLabels = Math.max(2, Math.floor(plotW / 64));
  const stride = Math.max(1, Math.ceil(data.length / maxLabels));

  const act = active !== null ? data[active] : null;
  const actTop = active !== null ? y(totals[active] ?? 0) : 0;

  return (
    <div ref={ref} className="relative outline-none focus-visible:rounded-[12px] focus-visible:ring-2 focus-visible:ring-lime/40" role="img" aria-label={label} {...keys} onPointerLeave={() => setActive(null)}>
      <svg width={width} height={padT + height + axisH} className="block overflow-visible" aria-hidden="true">
        {width > 0 && (
          <>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={width} y1={y(t)} y2={y(t)} stroke={t === 0 ? BASELINE : GRID} strokeWidth={1} shapeRendering="crispEdges" />
                <text x={padL - 10} y={y(t)} dy="0.32em" textAnchor="end" fill={TICK} fontSize={10.5} className="tabular-nums">
                  {fmt(t)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = colX(i) - barW / 2;
              return (
                <g key={i} style={{ opacity: active === null || active === i ? 1 : 0.35 }} className="transition-opacity duration-200">
                  {stack(d.values, (v) => Math.max(2, (v / top) * height), y(0)).map((seg, k, all) => (
                    <path key={seg.s} d={topRounded(x, seg.top, barW, seg.h, k === all.length - 1 ? 4 : 0)} fill={series[seg.s]?.color} />
                  ))}
                  {(i === data.length - 1 || (data.length - 1 - i) % stride === 0) && (
                    <text
                      x={colX(i)}
                      y={padT + height + 17}
                      textAnchor={colX(i) + 24 > width ? "end" : colX(i) - 24 < padL - 8 ? "start" : "middle"}
                      fill={active === i ? "rgba(255,255,255,.85)" : TICK}
                      fontSize={10.5}
                    >
                      {d.short}
                    </text>
                  )}
                  <rect x={padL + i * band} y={padT} width={band} height={height} fill="transparent" onPointerEnter={() => setActive(i)} />
                </g>
              );
            })}
          </>
        )}
      </svg>
      {act && active !== null && (
        <Tooltip
          x={colX(active)}
          y={Math.min(actTop, padT + height - 12) - 10}
          width={width}
          title={act.title}
          rows={[
            ...[...act.values.keys()].reverse().map((s) => ({ color: series[s]?.color, value: format(act.values[s] ?? 0), label: series[s]?.label })),
            ...(act.values.length > 1 ? [{ value: format(totals[active] ?? 0), label: "Total" }] : []),
          ]}
        />
      )}
    </div>
  );
}

/* ---------- line ---------- */

export function LineChart({
  points,
  color,
  format,
  formatX,
  label,
  height = 150,
}: {
  points: { t: number; v: number }[];
  color: string;
  format: (n: number) => string;
  formatX: (t: number) => string;
  label: string;
  height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const keys = useKeyNav(points.length, active, setActive);
  const grad = useId();

  const vs = points.map((p) => p.v);
  const ticks = rangeTicks(Math.min(...vs), Math.max(...vs), 3);
  const lo = ticks[0] ?? 0;
  const hi = ticks[ticks.length - 1] ?? 1;
  const fmt = axisFormat(ticks);
  const padL = Math.max(...ticks.map((t) => fmt(t).length)) * 6.4 + 12;
  const padR = 6;
  const padT = 10;
  const axisH = 24;
  const t0 = points[0]?.t ?? 0;
  const t1 = points[points.length - 1]?.t ?? 1;
  const x = (t: number) => padL + ((t - t0) / Math.max(1, t1 - t0)) * Math.max(0, width - padL - padR);
  const y = (v: number) => padT + height - ((v - lo) / Math.max(1e-9, hi - lo)) * height;

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(2)},${y(p.v).toFixed(2)}`).join("");
  const area = points.length ? `${line}L${x(t1).toFixed(2)},${padT + height}L${x(t0).toFixed(2)},${padT + height}Z` : "";
  const last = points[points.length - 1];
  const act = active !== null ? points[active] : null;

  const nearest = (clientX: number, el: Element) => {
    const px = clientX - el.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(points[i]!.t) - px) < Math.abs(x(points[best]!.t) - px)) best = i;
    return best;
  };

  const xLabels = points.length > 1 ? [0, Math.floor((points.length - 1) / 2), points.length - 1] : [];

  return (
    <div
      ref={ref}
      className="relative touch-pan-y outline-none focus-visible:rounded-[12px] focus-visible:ring-2 focus-visible:ring-lime/40"
      role="img"
      aria-label={label}
      {...keys}
      onPointerMove={(e) => points.length && setActive(nearest(e.clientX, e.currentTarget))}
      onPointerLeave={() => setActive(null)}
    >
      <svg width={width} height={padT + height + axisH} className="block overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={grad} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity={0.16} />
            <stop offset="1" stopColor={color} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        {width > 0 && last && (
          <>
            {ticks.map((t, i) => (
              <g key={t}>
                <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke={i === 0 ? BASELINE : GRID} strokeWidth={1} shapeRendering="crispEdges" />
                <text x={padL - 10} y={y(t)} dy="0.32em" textAnchor="end" fill={TICK} fontSize={10.5}>
                  {fmt(t)}
                </text>
              </g>
            ))}
            {xLabels.map((i, k) => (
              <text key={i} x={x(points[i]!.t)} y={padT + height + 17} textAnchor={k === 0 ? "start" : k === xLabels.length - 1 ? "end" : "middle"} fill={TICK} fontSize={10.5}>
                {formatX(points[i]!.t)}
              </text>
            ))}
            <path d={area} fill={`url(#${grad})`} />
            <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {act ? (
              <>
                <line x1={x(act.t)} x2={x(act.t)} y1={padT} y2={padT + height} stroke="rgba(255,255,255,.28)" strokeWidth={1} shapeRendering="crispEdges" />
                <circle cx={x(act.t)} cy={y(act.v)} r={4} fill={color} stroke={SURFACE} strokeWidth={2} />
              </>
            ) : (
              <circle cx={x(last.t)} cy={y(last.v)} r={4} fill={color} stroke={SURFACE} strokeWidth={2} />
            )}
          </>
        )}
      </svg>
      {act && <Tooltip x={x(act.t)} y={y(act.v) - 12} width={width} title={formatX(act.t)} rows={[{ color, value: format(act.v), label: "per USDC" }]} />}
    </div>
  );
}

/* ---------- segmented bars ---------- */

export interface Part {
  key: string;
  label: string;
  color: string;
  value: number;
  /** Shown in the hover/focus readout, e.g. "1,240 USDC". */
  amount: string;
}

/** One whole split into parts: each block prints its share where it fits. */
export function SplitBar({ parts, label }: { parts: Part[]; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<string | null>(null);
  const total = parts.reduce((a, p) => a + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  const usable = Math.max(0, width - (shown.length - 1) * 2);
  const geo: (Part & { left: number; w: number; share: number })[] = [];
  for (const p of shown) {
    const prev = geo[geo.length - 1];
    const w = total ? (p.value / total) * usable : 0;
    geo.push({ ...p, left: prev ? prev.left + prev.w + 2 : 0, w, share: total ? Math.round((p.value / total) * 100) : 0 });
  }
  const act = geo.find((g) => g.key === active);

  return (
    <div ref={ref} className="relative" role="group" aria-label={label}>
      <div className="flex h-7 gap-[2px]">
        {total === 0 ? (
          <div className="h-full flex-1 rounded-[4px] bg-white/[.05]" />
        ) : (
          geo.map((g) => (
            <div
              key={g.key}
              tabIndex={0}
              role="img"
              aria-label={`${g.label}: ${g.amount}, ${g.share}%`}
              onPointerEnter={() => setActive(g.key)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(g.key)}
              onBlur={() => setActive(null)}
              className="flex h-full min-w-[3px] items-center overflow-visible rounded-[4px] px-2 outline-none transition-[filter] duration-200 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-white/60"
              style={{ width: g.w, background: g.color }}
            >
              {g.w >= 44 && (
                <span className="text-[12px] font-semibold tabular-nums" style={{ color: FILL_INK }}>
                  {g.share}%
                </span>
              )}
            </div>
          ))
        )}
      </div>
      {act && <Tooltip x={act.left + act.w / 2} y={-8} width={width} title={act.label} rows={[{ color: act.color, value: act.amount, label: `${act.share}%` }]} />}
    </div>
  );
}

/** Thin split with no text: the rows beside it carry the figures. */
export function ThinBar({ parts, label }: { parts: { key: string; color: string; value: number }[]; label: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div role="img" aria-label={label} className="flex h-2 gap-[2px] overflow-hidden rounded-full bg-white/[.05]">
      {total > 0 && parts.filter((p) => p.value > 0).map((p) => <span key={p.key} className="h-full min-w-[3px]" style={{ flexGrow: p.value, flexBasis: 0, background: p.color }} />)}
    </div>
  );
}

/** Ranked horizontal bar: 8px, rounded data end, square at the start. */
export function RankBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.max(1.5, (value / max) * 100) : 0;
  return (
    <span aria-hidden="true" className="relative block h-2 flex-1 overflow-hidden">
      <span className="absolute inset-y-0 left-0 rounded-r-[4px] transition-[width] duration-700 ease-[var(--ease-soft)]" style={{ width: `${pct}%`, background: color }} />
    </span>
  );
}
