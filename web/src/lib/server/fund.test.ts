import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Address, Hex } from "viem";
import { priceFunding } from "../payout/math";
import { claimFunding, signFundQuote, type FundDeps } from "./fund";
import type { PaidTransaction } from "./paystack";
import type { Store } from "./store";
import type { OnChain } from "./treasury";

process.env.QUOTE_SECRET = "test-secret";

const REF = "fund_0123456789abcdef01234567";
const TO = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed" as Address;
const RATE = BigInt(136_500); // ₦1,365.00 per USDC
const KOBO = BigInt(1_000_000); // ₦10,000
const PRICE = priceFunding(KOBO, RATE);

function memoryStore(): Store {
  const map = new Map<string, string>();
  return {
    durable: true,
    get: async (k) => map.get(k) ?? null,
    claim: async (k, v) => (map.has(k) ? false : (map.set(k, v), true)),
    set: async (k, v) => void map.set(k, v),
    del: async (k) => void map.delete(k),
    delIf: async (k, v) => map.get(k) === v && map.delete(k),
  };
}

const token = (over: Partial<Parameters<typeof signFundQuote>[0]> = {}) =>
  signFundQuote({ ref: REF, to: TO, kobo: KOBO, fee: PRICE.fee, usdc: PRICE.usdc, rate: RATE, exp: Date.now() + 60_000, ...over });

const paid = (over: Partial<PaidTransaction> = {}): PaidTransaction => ({
  reference: REF,
  status: "success",
  amount: Number(KOBO),
  currency: "NGN",
  paid_at: new Date().toISOString(),
  metadata: JSON.stringify({ fulfil: token() }),
  ...over,
});

let chainState: OnChain;
let sent: { to: Address; usdc: bigint; hash: Hex }[];
let deps: FundDeps;

beforeEach(() => {
  chainState = "pending";
  sent = [];
  deps = {
    store: memoryStore(),
    verify: vi.fn(async () => paid()),
    send: vi.fn(async ({ to, usdc, persist }) => {
      const hash = `0x${String(sent.length + 1).padStart(64, "0")}` as Hex;
      await persist({ hash, raw: "0xraw" as Hex, nonce: sent.length });
      await new Promise((r) => setTimeout(r, 5));
      sent.push({ to, usdc, hash });
      return hash;
    }),
    state: vi.fn(async () => chainState),
    broadcast: vi.fn(async () => {}),
    rate: vi.fn(async () => RATE),
  };
});

describe("priceFunding", () => {
  it("takes 0.7% of the naira and converts the rest, rounding down", () => {
    expect(PRICE.fee).toBe(BigInt(7_000)); // ₦70
    expect(PRICE.usdc).toBe(((KOBO - BigInt(7_000)) * BigInt(1e6)) / RATE);
    expect(Number(PRICE.usdc) / 1e6).toBeCloseTo(7.2747, 3);
  });
});

describe("claimFunding", () => {
  it("does nothing until Paystack says the payment succeeded", async () => {
    deps.verify = vi.fn(async () => null);
    expect((await claimFunding(REF, deps)).state).toBe("unpaid");
    deps.verify = vi.fn(async () => paid({ status: "ongoing" }));
    expect((await claimFunding(REF, deps)).state).toBe("unpaid");
    deps.verify = vi.fn(async () => paid({ status: "abandoned" }));
    expect((await claimFunding(REF, deps)).state).toBe("failed");
    expect(sent).toHaveLength(0);
  });

  it("sends the quoted USDC to the quoted wallet, then reports it sent once confirmed", async () => {
    const first = await claimFunding(REF, deps);
    expect(first).toMatchObject({ state: "sending", to: TO, usdc: PRICE.usdc.toString() });
    expect(sent).toEqual([{ to: TO, usdc: PRICE.usdc, hash: first.txHash }]);

    // still in flight: re-sends the same signed transaction, never a new one
    expect((await claimFunding(REF, deps)).state).toBe("sending");
    expect(deps.broadcast).toHaveBeenCalledWith("0xraw");

    chainState = "confirmed";
    expect((await claimFunding(REF, deps)).state).toBe("sent");
    expect((await claimFunding(REF, deps)).state).toBe("sent");
    expect(sent).toHaveLength(1);
  });

  it("sends once under concurrent claims (browser + webhook + retries)", async () => {
    const all = await Promise.all(Array.from({ length: 8 }, () => claimFunding(REF, deps)));
    expect(all.every((r) => r.state === "sending")).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it("rejects a payment whose price Fulfil didn't sign", async () => {
    // same signature, but the price inside bumped to 1,000 USDC
    const [body, sig] = token().split(".");
    const p = JSON.parse(Buffer.from(body!, "base64url").toString());
    const forged = `${Buffer.from(JSON.stringify({ ...p, usdc: "1000000000" })).toString("base64url")}.${sig}`;
    deps.verify = vi.fn(async () => paid({ metadata: { fulfil: forged } }));
    await expect(claimFunding(REF, deps)).rejects.toMatchObject({ code: "bad_quote" });
    deps.verify = vi.fn(async () => paid({ metadata: { fulfil: undefined } }));
    await expect(claimFunding(REF, deps)).rejects.toMatchObject({ code: "bad_quote" });
    expect(sent).toHaveLength(0);
  });

  it("rejects a price signed for another payment, or an underpayment", async () => {
    deps.verify = vi.fn(async () => paid({ metadata: { fulfil: token({ ref: "fund_ffffffffffffffffffffffff" }) } }));
    await expect(claimFunding(REF, deps)).rejects.toMatchObject({ code: "quote_mismatch" });
    deps.verify = vi.fn(async () => paid({ amount: Number(KOBO) - 100 }));
    await expect(claimFunding(REF, deps)).rejects.toMatchObject({ code: "amount_mismatch" });
    deps.verify = vi.fn(async () => paid({ currency: "USD" }));
    await expect(claimFunding(REF, deps)).rejects.toMatchObject({ code: "amount_mismatch" });
    expect(sent).toHaveLength(0);
  });

  it("re-sends only when the first transfer provably can't land", async () => {
    await claimFunding(REF, deps);
    chainState = "dropped";
    const again = await claimFunding(REF, deps);
    expect(again.state).toBe("sending");
    expect(sent).toHaveLength(2);
    expect(again.txHash).toBe(sent[1]!.hash);
  });

  it("frees the payment for a retry if nothing was signed", async () => {
    deps.send = vi.fn(async () => {
      throw new Error("treasury low");
    });
    await expect(claimFunding(REF, deps)).rejects.toThrow("treasury low");
    deps.send = vi.fn(async ({ persist }) => {
      await persist({ hash: "0xabc" as Hex, raw: "0xraw" as Hex, nonce: 0 });
      return "0xabc" as Hex;
    });
    expect((await claimFunding(REF, deps)).txHash).toBe("0xabc");
  });

  it("keeps a signed transfer if its broadcast fails, and re-sends that same one", async () => {
    deps.send = vi.fn(async ({ persist }) => {
      await persist({ hash: "0xdef" as Hex, raw: "0xsigned" as Hex, nonce: 0 });
      throw new Error("rpc timeout");
    });
    expect(await claimFunding(REF, deps)).toMatchObject({ state: "sending", txHash: "0xdef" });
    await claimFunding(REF, deps);
    expect(deps.broadcast).toHaveBeenCalledWith("0xsigned");
    expect(deps.send).toHaveBeenCalledTimes(1);
  });

  it("honours the shown price if paid in time; after that, the lower of it and today's", async () => {
    const late = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
    deps.verify = vi.fn(async () => paid({ paid_at: late }));
    deps.rate = vi.fn(async () => RATE * BigInt(2)); // naira weaker: fewer USDC
    const worse = await claimFunding(REF, deps);
    expect(BigInt(worse.usdc!)).toBe(priceFunding(KOBO, RATE * BigInt(2)).usdc);

    deps.store = memoryStore();
    deps.rate = vi.fn(async () => RATE / BigInt(2)); // naira stronger: still the quoted amount
    const better = await claimFunding(REF, deps);
    expect(BigInt(better.usdc!)).toBe(PRICE.usdc);
  });

  it("refuses malformed references", async () => {
    await expect(claimFunding("fund_../../etc", deps)).rejects.toMatchObject({ code: "bad_reference" });
  });
});
