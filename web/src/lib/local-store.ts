"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Address, Hex } from "viem";
import { SIDEBAR_KEY } from "./sidebar-state";
import { parse, stringify } from "./storage";

/**
 * Tiny localStorage-backed stores for UI-only preferences (role, approved recipients).
 * Same-tab writes notify through a custom event; other tabs through `storage`.
 */
const EVENT = "fulfil:local-store";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
}

function writeKey(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  window.dispatchEvent(new Event(EVENT));
}

/* ---------- role ---------- */

export type Role = "payer" | "operator";
const roleKey = (address: Address) => `fulfil.role.${address.toLowerCase()}`;

export function useRole(address: Address | undefined): [Role | null, (role: Role) => void] {
  const role = useSyncExternalStore(
    subscribe,
    () => (address ? (localStorage.getItem(roleKey(address)) as Role | null) : null),
    () => null,
  );
  const setRole = useCallback((r: Role) => address && writeKey(roleKey(address), r), [address]);
  return [role, setRole];
}

/* ---------- approved recipients ---------- */

export interface ApprovedRecipient {
  id: string;
  label: string;
  bankName: string;
  /** "•••• 4821": never the full account number. */
  mask: string;
  salt: Hex;
  beneficiaryHash: Hex;
  createdAt: number;
}

const recipientsKey = (owner: Address) => `fulfil.recipients.${owner.toLowerCase()}`;
const EMPTY: ApprovedRecipient[] = [];
const cache = new Map<string, { raw: string | null; value: ApprovedRecipient[] }>();

function readRecipients(owner: Address): ApprovedRecipient[] {
  const key = recipientsKey(owner);
  const raw = localStorage.getItem(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value; // stable snapshot for useSyncExternalStore
  const value = raw ? parse<ApprovedRecipient[]>(raw) : EMPTY;
  cache.set(key, { raw, value });
  return value;
}

export function useApprovedRecipients(owner: Address | undefined) {
  const recipients = useSyncExternalStore(
    subscribe,
    () => (owner ? readRecipients(owner) : EMPTY),
    () => EMPTY,
  );
  const add = useCallback(
    (r: ApprovedRecipient) => owner && writeKey(recipientsKey(owner), stringify([r, ...readRecipients(owner)])),
    [owner],
  );
  const remove = useCallback(
    (id: string) => owner && writeKey(recipientsKey(owner), stringify(readRecipients(owner).filter((r) => r.id !== id))),
    [owner],
  );
  return { recipients, add, remove };
}

/* ---------- per-wallet lists (activity, recent recipients) ---------- */

const listCache = new Map<string, { raw: string | null; value: unknown[] }>();
const NONE: never[] = [];

function readList<T>(key: string): T[] {
  const raw = localStorage.getItem(key);
  const hit = listCache.get(key);
  if (hit && hit.raw === raw) return hit.value as T[];
  let value: T[] = NONE;
  try {
    value = raw ? parse<T[]>(raw) : NONE;
  } catch {
    value = NONE;
  }
  listCache.set(key, { raw, value });
  return value;
}

function useList<T extends { id: string }>(key: string | null, max: number) {
  const items = useSyncExternalStore(
    subscribe,
    () => (key ? readList<T>(key) : (NONE as T[])),
    () => NONE as T[],
  );
  /** Inserts or replaces by id, newest first. */
  const upsert = useCallback(
    (item: T) => {
      if (!key) return;
      const rest = readList<T>(key).filter((i) => i.id !== item.id);
      writeKey(key, stringify([item, ...rest].slice(0, max)));
    },
    [key, max],
  );
  const patch = useCallback(
    (id: string, changes: Partial<T>) => {
      if (!key) return;
      writeKey(key, stringify(readList<T>(key).map((i) => (i.id === id ? { ...i, ...changes } : i))));
    },
    [key],
  );
  const remove = useCallback((id: string) => key && writeKey(key, stringify(readList<T>(key).filter((i) => i.id !== id))), [key]);
  return { items, upsert, patch, remove };
}

export type ActivityStatus = "sending" | "processing" | "success" | "failed";

export interface ActivityItem {
  id: string;
  /** naira: bank payout · crypto: USDC send · fund: naira top-up (USDC in) */
  kind: "naira" | "crypto" | "fund";
  createdAt: number;
  status: ActivityStatus;
  /** USDC (6 dp) that left the wallet, as a decimal string of minor units. */
  usdc: string;
  /** App fee as USDC (6 dp); for top-ups, the naira fee converted at the rate. */
  fee?: string;
  /** Top-ups: the app fee in kobo, as charged. */
  feeKobo?: string;
  kobo?: string;
  rate?: string;
  txHash?: Hex;
  reference?: string;
  /** Account name or wallet address. */
  to: string;
  /** "GTBank · •••• 6789" or a short address. */
  toDetail: string;
  error?: string;
  /** What a failed bank payout needs to be retried (same transaction, so it can't double-pay). */
  retry?: { token: string; bankCode: string; accountNumber: string };
}

export function useActivity(owner: Address | undefined) {
  const { items, upsert, patch } = useList<ActivityItem>(owner ? `fulfil.activity.${owner.toLowerCase()}` : null, 100);
  return { activity: items, upsert, patch };
}

export interface RecentRecipient {
  /** `${bankCode}:${accountNumber}` */
  id: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  lastUsed: number;
}

export function useRecentRecipients(owner: Address | undefined) {
  const { items, upsert, remove } = useList<RecentRecipient>(owner ? `fulfil.recipients.v2.${owner.toLowerCase()}` : null, 12);
  return { recipients: items, save: upsert, remove };
}

/* ---------- privacy ---------- */

const HIDE_KEY = "fulfil.hideBalance";

/** Hides balances across the app (remembered on this device). */
export function useHideBalance(): [boolean, (hide: boolean) => void] {
  const hidden = useSyncExternalStore(subscribe, () => localStorage.getItem(HIDE_KEY) === "1", () => false);
  const set = useCallback((hide: boolean) => writeKey(HIDE_KEY, hide ? "1" : null), []);
  return [hidden, set];
}

/* ---------- receipt email (top-ups) ---------- */

const EMAIL_KEY = "fulfil.email";

/** The email Paystack sends top-up receipts to (remembered on this device only). */
export function useSavedEmail(): [string, (email: string) => void] {
  const email = useSyncExternalStore(subscribe, () => localStorage.getItem(EMAIL_KEY) ?? "", () => "");
  const set = useCallback((value: string) => writeKey(EMAIL_KEY, value || null), []);
  return [email, set];
}

/* ---------- sidebar ---------- */

/** Whether the desktop sidebar is collapsed to icons (remembered on this device). */
export function useSidebarCollapsed(): [boolean, (collapsed: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, () => localStorage.getItem(SIDEBAR_KEY) === "collapsed", () => false);
  const setCollapsed = useCallback((next: boolean) => {
    if (next) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
    writeKey(SIDEBAR_KEY, next ? "collapsed" : null);
  }, []);
  return [collapsed, setCollapsed];
}
