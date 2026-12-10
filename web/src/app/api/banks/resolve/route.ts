import { connection, type NextRequest } from "next/server";
import { ApiError, errorResponse, json } from "@/lib/server/http";
import { resolveAccount } from "@/lib/server/paystack";

/** GET /api/banks/resolve?bank_code=058&account_number=0123456789 → { accountName } */
export async function GET(req: NextRequest) {
  await connection();
  try {
    const bankCode = req.nextUrl.searchParams.get("bank_code") ?? "";
    const accountNumber = req.nextUrl.searchParams.get("account_number") ?? "";
    if (!/^[0-9A-Za-z]{2,12}$/.test(bankCode)) throw new ApiError("Choose a bank.");
    if (!/^\d{10}$/.test(accountNumber)) throw new ApiError("Account numbers have 10 digits.");
    return json({ accountName: await resolveAccount(accountNumber, bankCode) });
  } catch (e) {
    return errorResponse(e);
  }
}
