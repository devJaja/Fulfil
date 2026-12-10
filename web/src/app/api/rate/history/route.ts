import { connection } from "next/server";
import { errorResponse } from "@/lib/server/http";
import { getRateHistory } from "@/lib/server/rate";

/** GET /api/rate/history: daily naira per USDC for the last 90 days. */
export async function GET() {
  await connection();
  try {
    const points = await getRateHistory();
    return Response.json({ points }, { headers: { "Cache-Control": "public, max-age=900, s-maxage=3600" } });
  } catch (e) {
    return errorResponse(e);
  }
}
