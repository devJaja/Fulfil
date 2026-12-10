import { redirect } from "next/navigation";

/** Old "send to a person" page: sending now lives at /app/send. */
export default function SendToPersonPage() {
  redirect("/app/send");
}
