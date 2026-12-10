/**
 * Tiny key-value store for things that must survive between requests, such as
 * "this Paystack payment was already credited". Server-only.
 *
 * Uses Upstash Redis over REST when UPSTASH_REDIS_REST_URL/TOKEN (or Vercel's
 * KV_REST_API_URL/TOKEN) are set. Otherwise it falls back to memory, which only
 * works within one server process: fine locally and in Paystack test mode, not in
 * production (see requireDurableStore).
 */
import { ApiError } from "./http";

export interface Store {
  readonly durable: boolean;
  get(key: string): Promise<string | null>;
  /** Sets only if the key is absent. True if this call set it. Atomic. */
  claim(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Deletes only if the value is still `expected`. True if it deleted. Atomic. */
  delIf(key: string, expected: string): Promise<boolean>;
}

const DEL_IF = 'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end';

/* ---------- Upstash (Redis over HTTPS) ---------- */

function upstash(url: string, token: string): Store {
  const run = async (command: (string | number)[]) => {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(8_000),
        cache: "no-store",
      });
    } catch {
      throw new ApiError("Storage is unreachable. Please try again.", 503, "store_unreachable");
    }
    const body = (await res.json().catch(() => null)) as { result?: unknown; error?: string } | null;
    if (!res.ok || !body || body.error) throw new ApiError("Storage error. Please try again.", 503, "store_error");
    return body.result;
  };
  return {
    durable: true,
    get: async (key) => ((await run(["GET", key])) as string | null) ?? null,
    claim: async (key, value, ttl) => (await run(["SET", key, value, "NX", "EX", ttl])) === "OK",
    set: async (key, value, ttl) => void (await run(ttl ? ["SET", key, value, "EX", ttl] : ["SET", key, value])),
    del: async (key) => void (await run(["DEL", key])),
    delIf: async (key, expected) => Number(await run(["EVAL", DEL_IF, 1, key, expected])) === 1,
  };
}

/* ---------- memory ---------- */

function memory(): Store {
  const g = globalThis as unknown as { __fulfilStore?: Map<string, { value: string; until: number }> };
  const map = (g.__fulfilStore ??= new Map());
  const live = (key: string) => {
    const hit = map.get(key);
    if (hit && hit.until < Date.now()) map.delete(key);
    return map.get(key) ?? null;
  };
  const until = (ttl?: number) => (ttl ? Date.now() + ttl * 1000 : Number.POSITIVE_INFINITY);
  return {
    durable: false,
    get: async (key) => live(key)?.value ?? null,
    claim: async (key, value, ttl) => {
      if (live(key)) return false;
      map.set(key, { value, until: until(ttl) });
      return true;
    },
    set: async (key, value, ttl) => void map.set(key, { value, until: until(ttl) }),
    del: async (key) => void map.delete(key),
    delIf: async (key, expected) => live(key)?.value === expected && map.delete(key),
  };
}

let instance: Store | null = null;

export function store(): Store {
  if (instance) return instance;
  const url = (process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL)?.trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN)?.trim();
  instance = url && token ? upstash(url, token) : memory();
  if (!instance.durable) console.warn("[store] no UPSTASH_REDIS_REST_URL/TOKEN: using memory (one process only)");
  return instance;
}

/** Real money needs a store that every server instance shares. */
export function requireDurableStore(live: boolean) {
  if (live && !store().durable) {
    throw new ApiError("Top-ups need shared storage in live mode (set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN).", 503, "not_configured");
  }
}
