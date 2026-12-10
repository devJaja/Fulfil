import type { Hex } from "viem";
import { payoutCommitment, payoutReference, QUOTE_GRACE_MS } from "@/lib/payout/math";
import { ApiError, errorResponse, json, readJson } from "@/lib/server/http";
import { createRecipient, findTransfer, initiateTransfer, resolveAccount, type Transfer } from "@/lib/server/paystack";
import { readQuote } from "@/lib/server/quote";
import { verifyFunding } from "@/lib/server/verify-usdc";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * POST /api/payouts { token, txHash, bankCode, accountNumber }
 *
 * Pays naira once the USDC is in the treasury:
 *   1. the quote is one we signed,
 *   2. the transaction moved exactly the quoted USDC to the treasury and commits to this bank account,
 *   3. the account name comes from Paystack, never from the browser,
 *   4. the Paystack reference is derived from the transaction, so a transfer is paid out at most once.
 * Safe to call again with the same body: it returns the existing payout.
 */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const token = str(body.token);
    const txHash = str(body.txHash) as Hex;
    const bankCode = str(body.bankCode);
    const accountNumber = str(body.accountNumber);
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) throw new ApiError("Missing the transaction hash.");
    if (!/^[0-9A-Za-z]{2,12}$/.test(bankCode)) throw new ApiError("Choose a bank.");
    if (!/^\d{10}$/.test(accountNumber)) throw new ApiError("Account numbers have 10 digits.");

    const quote = readQuote(token);
    const funded = await verifyFunding({
      txHash,
      treasury: quote.treasury,
      total: quote.total,
      commitment: payoutCommitment(token, bankCode, accountNumber),
      notAfter: quote.expiresAt + QUOTE_GRACE_MS,
    });

    const reference = payoutReference(txHash);
    const accountName = await resolveAccount(accountNumber, bankCode);

    let transfer: Transfer | null = await findTransfer(reference);
    if (!transfer) {
      const recipient = await createRecipient({ name: accountName, accountNumber, bankCode });
      try {
        transfer = await initiateTransfer({ kobo: quote.kobo, recipient, reference, reason: "Fulfil payout" });
      } catch (e) {
        // a parallel request may have created it first (Paystack rejects the duplicate reference)
        transfer = await findTransfer(reference);
        if (!transfer) throw e;
      }
    }

    return json({
      reference,
      status: transfer.status,
      accountName,
      kobo: quote.kobo.toString(),
      payer: funded.payer,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
