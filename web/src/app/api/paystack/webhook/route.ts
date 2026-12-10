import { createHmac, timingSafeEqual } from "node:crypto";
import { FUND_REFERENCE_RE } from "@/lib/payout/math";
import { paystackSecret } from "@/lib/server/config";
import { claimFunding } from "@/lib/server/fund";

/**
 * POST /api/paystack/webhook: Paystack event notifications (transfer.success,
 * transfer.failed, transfer.reversed, …). Verified with the x-paystack-signature
 * header: HMAC-SHA512 of the raw body with the secret key.
 *
 * charge.success for a top-up sends its USDC (idempotent, so it doesn't matter whether
 * the browser or this webhook gets there first). Payout status is read from Paystack on
 * demand, so transfer events are only logged.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  let secret: string;
  try {
    secret = paystackSecret();
  } catch {
    return new Response("Not configured", { status: 503 });
  }

  const given = Buffer.from(req.headers.get("x-paystack-signature") ?? "", "hex");
  const expected = createHmac("sha512", secret).update(raw).digest();
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Invalid signature", { status: 401 });
  }

  try {
    const event = JSON.parse(raw) as { event?: string; data?: { reference?: string; status?: string; amount?: number } };
    console.info("[paystack]", event.event, event.data?.reference ?? "", event.data?.status ?? "", event.data?.amount ?? "");
    const ref = event.data?.reference;
    if (event.event === "charge.success" && ref && FUND_REFERENCE_RE.test(ref)) {
      // claimFunding re-checks the payment with Paystack itself; the event body is only a hint
      const res = await claimFunding(ref).catch((e) => ({ state: "error", message: e instanceof Error ? e.message : String(e) }));
      console.info("[fund] webhook", ref, res.state, "message" in res ? (res.message ?? "") : "");
    }
  } catch {
    /* acknowledged anyway: Paystack retries non-2xx */
  }
  return new Response("ok", { status: 200 });
}
