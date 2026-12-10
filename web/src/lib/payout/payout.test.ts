import { describe, expect, it } from "vitest";
import { decodeFunctionData, getAddress, parseUnits, slice, type Hex } from "viem";
import { ERC20_ABI } from "../chain";
import { compareNames } from "../agent/invoice";
import { matchBank } from "./banks";
import { payoutCalldata, payoutCommitment, payoutReference, priceNaira, REFERENCE_RE, usdcToKobo } from "./math";

const RATE = BigInt(136_502); // ₦1,365.02 per USDC, in kobo
const usdc = (v: string) => parseUnits(v, 6);
const kobo = (v: string) => parseUnits(v, 2);

describe("priceNaira", () => {
  it("adds a 0.7% fee on top of the converted amount", () => {
    const p = priceNaira(kobo("136502"), RATE); // exactly 100 USDC
    expect(p.principal).toBe(usdc("100"));
    expect(p.fee).toBe(usdc("0.7"));
    expect(p.total).toBe(usdc("100.7"));
  });

  it("rounds USDC up so the treasury is never short", () => {
    const p = priceNaira(kobo("1000"), RATE);
    // the principal must convert back to at least the naira paid out
    expect(usdcToKobo(p.principal, RATE)).toBeGreaterThanOrEqual(kobo("1000"));
    expect(usdcToKobo(p.principal - BigInt(1), RATE)).toBeLessThan(kobo("1000"));
    expect(p.fee * BigInt(10_000)).toBeGreaterThanOrEqual(p.principal * BigInt(70));
  });

  it("rejects a zero rate", () => {
    expect(() => priceNaira(kobo("100"), BigInt(0))).toThrow();
  });
});

describe("payout calldata", () => {
  const treasury = getAddress("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");
  const commitment = payoutCommitment("token.sig", "058", "0123456789");

  it("is a normal ERC-20 transfer with the commitment appended", () => {
    const data = payoutCalldata(treasury, usdc("100.7"), commitment);
    const { functionName, args } = decodeFunctionData({ abi: ERC20_ABI, data });
    expect(functionName).toBe("transfer");
    expect(args).toEqual([treasury, usdc("100.7")]);
    expect(slice(data, -32)).toBe(commitment);
  });

  it("changes when the bank account changes", () => {
    expect(payoutCommitment("token.sig", "058", "0123456788")).not.toBe(commitment);
    expect(payoutCommitment("token.sig", "057", "0123456789")).not.toBe(commitment);
    expect(payoutCommitment("other.sig", "058", "0123456789")).not.toBe(commitment);
  });
});

describe("payoutReference", () => {
  it("is stable per transaction and fits Paystack's format", () => {
    const hash = `0x${"ab".repeat(32)}` as Hex;
    const ref = payoutReference(hash);
    expect(ref).toBe(payoutReference(hash));
    expect(ref).toMatch(REFERENCE_RE);
    expect(ref.length).toBeLessThanOrEqual(50);
  });
});

describe("matchBank", () => {
  const banks = [
    { code: "058", name: "Guaranty Trust Bank", slug: "guaranty-trust-bank" },
    { code: "044", name: "Access Bank", slug: "access-bank" },
    { code: "063", name: "Access Bank (Diamond)", slug: "access-bank-diamond" },
    { code: "033", name: "United Bank For Africa", slug: "united-bank-for-africa" },
    { code: "999992", name: "OPay Digital Services Limited (OPay)", slug: "paycom" },
    { code: "057", name: "Zenith Bank", slug: "zenith-bank" },
  ];
  it.each([
    ["GTBank", "058"],
    ["Guaranty Trust Bank Plc", "058"],
    ["UBA", "033"],
    ["Access Bank", "044"],
    ["Diamond Bank", "063"],
    ["Opay", "999992"],
    ["zenith", "057"],
  ])("%s → %s", (text, code) => expect(matchBank(text, banks)?.code).toBe(code));

  it("returns null when nothing fits", () => expect(matchBank("Bank of Nowhere", banks)).toBeNull());
});

describe("compareNames", () => {
  it.each([
    ["Adaeze Okafor", "OKAFOR ADAEZE", "match"],
    ["Adaeze Okafor", "OKAFOR ADAEZE CHIOMA", "match"],
    ["Adaeze Okafor Design Studio", "OKAFOR ADAEZE", "match"],
    ["Adaeze Okafor", "OKAFOR TUNDE", "partial"],
    ["Adaeze Okafor", "QUICKPAY VENTURES LTD", "none"],
  ] as const)("%s vs %s → %s", (a, b, want) => expect(compareNames(a, b)).toBe(want));
});
