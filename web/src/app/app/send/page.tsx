import { Suspense } from "react";
import type { Metadata } from "next";
import SendScreen from "@/components/app/screens/Send";
import { AppGate } from "@/components/app/AppShell";
import { SendSkeleton } from "@/components/app/skeletons";

export const metadata: Metadata = { title: "Send" };

export default function SendPage() {
  return (
    <AppGate skeleton={<SendSkeleton />}>
      <Suspense fallback={<SendSkeleton />}>
        <SendScreen />
      </Suspense>
    </AppGate>
  );
}
