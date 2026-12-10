import { connection } from "next/server";
import { errorResponse } from "@/lib/server/http";
import { listBanks } from "@/lib/server/paystack";

/** GET /api/banks: every Nigerian bank Paystack can pay out to, A–Z. */
export async function GET() {
  await connection();
  try {
    const banks = await listBanks();
    return Response.json({ banks }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
  } catch (e) {
    return errorResponse(e);
  }
}
