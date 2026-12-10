/**
 * Live USDC → NGN rate (kobo per 1 USDC). CoinGecko first, then a USD/NGN FX feed,
 * then NGN_PER_USDC from the environment. Cached in memory for a minute.
 */
import { cacheLife } from "next/cache";
import { ApiError } from "./http";

export interface Rate {
  /** Kobo per 1 USDC. */
  rate: bigint;
  source: string;
  updatedAt: number;
}

const TTL_MS = 60_000;
let cached: Rate | null = null;
let inflight: Promise<Rate> | null = null;

/** Rejects nonsense (a broken feed) before it can price a payout. */
const sane = (ngn: number) => Number.isFinite(ngn) && ngn > 100 && ngn < 100_000;
const toKobo = (ngn: number) => BigInt(Math.round(ngn * 100));

async function getJson(url: string) {
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json();
}

const SOURCES: { name: string; read: () => Promise<number> }[] = [
  {
    name: "CoinGecko",
    read: async () => (await getJson("https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=ngn"))?.["usd-coin"]?.ngn,
  },
  {
    name: "ExchangeRate-API",
    read: async () => (await getJson("https://open.er-api.com/v6/latest/USD"))?.rates?.NGN,
  },
];

async function load(): Promise<Rate> {
  for (const s of SOURCES) {
    try {
      const ngn = Number(await s.read());
      if (sane(ngn)) return { rate: toKobo(ngn), source: s.name, updatedAt: Date.now() };
    } catch (e) {
      console.warn("[rate]", s.name, e instanceof Error ? e.message : e);
    }
  }
  const fallback = Number(process.env.NGN_PER_USDC);
  if (sane(fallback)) return { rate: toKobo(fallback), source: "Fixed rate", updatedAt: Date.now() };
  // last known rate beats no rate for a few minutes
  if (cached && Date.now() - cached.updatedAt < 10 * TTL_MS) return cached;
  throw new ApiError("Couldn’t get the exchange rate. Please try again.", 503, "rate_unavailable");
}

export async function getRate(): Promise<Rate> {
  if (cached && Date.now() - cached.updatedAt < TTL_MS) return cached;
  inflight ??= load().finally(() => (inflight = null));
  cached = await inflight;
  return cached;
}

export interface RatePoint {
  /** Unix ms. */
  t: number;
  /** Naira per 1 USDC. */
  ngn: number;
}

/** Daily USDC → NGN for the last 90 days, oldest first (CoinGecko). Cached for an hour. */
export async function getRateHistory(): Promise<RatePoint[]> {
  "use cache";
  cacheLife("hours");

  let prices: unknown;
  try {
    prices = (await getJson("https://api.coingecko.com/api/v3/coins/usd-coin/market_chart?vs_currency=ngn&days=90&interval=daily"))?.prices;
  } catch (e) {
    console.warn("[rate] history", e instanceof Error ? e.message : e);
  }
  const points = (Array.isArray(prices) ? prices : [])
    .filter((p): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && sane(Number(p[1])))
    .map(([t, ngn]) => ({ t, ngn: Math.round(ngn * 100) / 100 }))
    .sort((a, b) => a.t - b.t);
  if (points.length < 2) throw new ApiError("Rate history is unavailable right now.", 503, "history_unavailable");
  return points;
}
