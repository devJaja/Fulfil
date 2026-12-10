import { createHmac, timingSafeEqual } from "node:crypto";
import { paystackSecret } from "@/lib/server/config";

/**
 * POST /api/paystack/webhook: Paystack event notifications (transfer.success,
 * transfer.failed, transfer.reversed, …). Verified with the x-paystack-signature
 * header: HMAC-SHA512 of the raw body with the secret key.
 *
 * The app reads payout status from Paystack on demand, so this only acknowledges
 * and logs. Hook persistence or alerts in here when a database is added.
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
  } catch {
    /* acknowledged anyway: Paystack retries non-2xx */
  }
  return new Response("ok", { status: 200 });
}
