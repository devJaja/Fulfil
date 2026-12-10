import { redirect } from "next/navigation";

/** Paystack's callback URL (used by its hosted checkout): back to the wallet. */
export default function PaystackCallbackPage() {
  redirect("/app/wallet");
}
