/**
 * Turns the activity log into what Home shows: totals for a period, a series per
 * day (or week), the bank/crypto split, status counts, top recipients and a few
 * highlights. Pure, so it is easy to test; amounts stay bigint until they are drawn.
 */
import type { ActivityItem } from "./local-store";

export type RangeKey = "7d" | "30d" | "90d";

export const RANGES: Record<RangeKey, { label: string; days: number; bucket: "day" | "week" }> = {
  "7d": { label: "7D", days: 7, bucket: "day" },
  "30d": { label: "30D", days: 30, bucket: "day" },
  "90d": { label: "90D", days: 91, bucket: "week" },
};

export interface Bucket {
  /** Local midnight that starts the bucket (ms). */
  start: number;
  end: number;
  /** USDC (6 dp) that left the wallet for bank payouts / crypto sends. */
  bank: bigint;
  crypto: bigint;
  fees: bigint;
  count: number;
}

export interface Recipient {
  key: string;
  kind: ActivityItem["kind"];
  to: string;
  detail: string;
  usdc: bigint;
  count: number;
}

export interface Insights {
  from: number;
  to: number;
  bucket: "day" | "week";
  buckets: Bucket[];
  /** USDC that left the wallet in the period (bank payouts include the fee). */
  sent: bigint;
  /** Same, for the period before, to show a change. */
  prevSent: bigint;
  bank: { usdc: bigint; kobo: bigint; count: number };
  crypto: { usdc: bigint; count: number };
  fees: bigint;
  /** Naira top-ups credited (or on their way) in the period. */
  added: { usdc: bigint; count: number };
  status: { success: number; processing: number; failed: number };
  top: Recipient[];
  largest: ActivityItem | null;
  average: bigint;
  favouriteBank: { name: string; count: number } | null;
  busiestWeekday: { day: number; count: number } | null;
  /** Any activity at all, in any period. */
  hasAny: boolean;
}

const ZERO = BigInt(0);
const big = (s: string | undefined) => {
  try {
    return s ? BigInt(s) : ZERO;
  } catch {
    return ZERO;
  }
};

/** Local midnight of the day `offset` days from the day of `ms` (DST-safe). */
export function dayStart(ms: number, offset = 0): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}

/** Money has left the wallet: counted in totals. Failed sends are not. */
export const counts = (a: ActivityItem) => a.status === "success" || a.status === "processing";

/** "GTBank · •••• 6789" → "GTBank". */
export const bankOf = (a: ActivityItem) => (a.kind === "naira" ? a.toDetail.split("·")[0]?.trim() || null : null);

export function buildInsights(activity: readonly ActivityItem[], range: RangeKey, now: number): Insights {
  const { days, bucket } = RANGES[range];
  const to = dayStart(now, 1);
  const from = dayStart(now, 1 - days);
  const prevFrom = dayStart(now, 1 - days * 2);
  const step = bucket === "day" ? 1 : 7;
  const n = Math.ceil(days / step);

  const buckets: Bucket[] = Array.from({ length: n }, (_, i) => ({
    start: dayStart(now, 1 - days + i * step),
    end: dayStart(now, 1 - days + (i + 1) * step),
    bank: ZERO,
    crypto: ZERO,
    fees: ZERO,
    count: 0,
  }));

  let sent = ZERO;
  let prevSent = ZERO;
  const bank = { usdc: ZERO, kobo: ZERO, count: 0 };
  const crypto = { usdc: ZERO, count: 0 };
  let fees = ZERO;
  const added = { usdc: ZERO, count: 0 };
  const status = { success: 0, processing: 0, failed: 0 };
  const people = new Map<string, Recipient>();
  const banks = new Map<string, number>();
  const weekdays = new Array<number>(7).fill(0);
  let largest: ActivityItem | null = null;
  let counted = 0;

  for (const a of activity) {
    const t = a.createdAt;
    // top-ups are money in: counted apart from what was sent
    if (a.kind === "fund") {
      if (t >= from && t < to && counts(a)) {
        added.usdc += big(a.usdc);
        added.count++;
        fees += big(a.fee);
        const b = buckets.find((x) => t >= x.start && t < x.end);
        if (b) b.fees += big(a.fee);
      }
      continue;
    }
    if (t >= prevFrom && t < from && counts(a)) prevSent += big(a.usdc);
    if (t < from || t >= to) continue;

    if (a.status === "success") status.success++;
    else if (a.status === "failed") status.failed++;
    else status.processing++;
    if (!counts(a)) continue;

    const usdc = big(a.usdc);
    const fee = big(a.fee);
    const b = buckets[Math.min(n - 1, buckets.findIndex((x) => t >= x.start && t < x.end))];
    if (b) {
      b[a.kind === "naira" ? "bank" : "crypto"] += usdc;
      b.fees += fee;
      b.count++;
    }

    sent += usdc;
    fees += fee;
    counted++;
    if (a.kind === "naira") {
      bank.usdc += usdc;
      bank.kobo += big(a.kobo);
      bank.count++;
      const name = bankOf(a);
      if (name) banks.set(name, (banks.get(name) ?? 0) + 1);
    } else {
      crypto.usdc += usdc;
      crypto.count++;
    }

    const key = `${a.kind}:${a.to.toLowerCase()}:${a.toDetail}`;
    const p = people.get(key) ?? { key, kind: a.kind, to: a.to, detail: a.toDetail, usdc: ZERO, count: 0 };
    p.usdc += usdc;
    p.count++;
    people.set(key, p);

    weekdays[new Date(t).getDay()]++;
    if (!largest || usdc > big(largest.usdc)) largest = a;
  }

  const top = [...people.values()].sort((a, b) => (b.usdc > a.usdc ? 1 : b.usdc < a.usdc ? -1 : b.count - a.count)).slice(0, 5);
  const fav = [...banks.entries()].sort((a, b) => b[1] - a[1])[0];
  const busiest = weekdays.reduce<{ day: number; count: number } | null>((best, count, day) => (count > 0 && (!best || count > best.count) ? { day, count } : best), null);

  return {
    from,
    to,
    bucket,
    buckets,
    sent,
    prevSent,
    bank,
    crypto,
    fees,
    added,
    status,
    top,
    largest,
    average: counted ? sent / BigInt(counted) : ZERO,
    favouriteBank: fav ? { name: fav[0], count: fav[1] } : null,
    busiestWeekday: busiest,
    hasAny: activity.length > 0,
  };
}

/** Percentage change, or null when there is nothing to compare with. */
export function change(now: bigint, before: bigint): number | null {
  if (before === ZERO) return null;
  return (Number(now - before) / Number(before)) * 100;
}
