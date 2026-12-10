import type { Bank } from "./api";

/** Everyday names for banks, most specific first (Diamond before Access). */
const ALIASES: [code: string, names: string[]][] = [
  ["063", ["access diamond", "diamond bank", "diamond"]],
  ["058", ["gtbank", "gtb", "gtco", "guaranty trust", "guaranty trust bank"]],
  ["033", ["uba", "united bank for africa"]],
  ["011", ["first bank", "firstbank", "fbn", "first bank of nigeria"]],
  ["214", ["fcmb", "first city monument", "first city monument bank"]],
  ["044", ["access", "access bank"]],
  ["057", ["zenith", "zenith bank"]],
  ["221", ["stanbic", "stanbic ibtc", "ibtc"]],
  ["232", ["sterling", "sterling bank"]],
  ["035", ["wema", "alat", "wema bank"]],
  ["032", ["union bank", "union"]],
  ["070", ["fidelity", "fidelity bank"]],
  ["050", ["ecobank", "eco bank"]],
  ["076", ["polaris", "polaris bank"]],
  ["082", ["keystone", "keystone bank"]],
  ["101", ["providus", "providus bank"]],
  ["215", ["unity", "unity bank"]],
  ["030", ["heritage", "heritage bank"]],
  ["301", ["jaiz", "jaiz bank"]],
  ["999992", ["opay", "o pay", "paycom"]],
  ["999991", ["palmpay", "palm pay"]],
  ["50211", ["kuda", "kuda bank", "kuda mfb"]],
  ["50515", ["moniepoint", "monie point", "moniepoint mfb"]],
];

const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Best Paystack bank for a free-text bank name from an invoice ("GTBank", "UBA plc"…). */
export function matchBank(text: string, banks: Bank[]): Bank | null {
  if (!text.trim() || banks.length === 0) return null;
  const w = words(text);
  for (const [code, names] of ALIASES) {
    if (names.some((n) => w.includes(` ${n} `))) {
      const b = banks.find((x) => x.code === code);
      if (b) return b;
    }
  }
  const t = squash(text);
  return (
    banks.find((b) => squash(b.name) === t) ??
    banks.find((b) => t.length >= 4 && squash(b.name).startsWith(t)) ??
    banks.find((b) => squash(b.name).length >= 5 && t.includes(squash(b.name))) ??
    null
  );
}
