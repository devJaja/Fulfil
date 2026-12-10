import { redirect } from "next/navigation";

/** Old "send to bank" page: sending now lives at /app/send. */
export default function PayPage() {
  redirect("/app/send");
}
