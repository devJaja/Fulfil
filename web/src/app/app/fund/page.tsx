import { Suspense } from "react";
import type { Metadata } from "next";
import FundScreen from "@/components/app/screens/Fund";
import { AppGate } from "@/components/app/AppShell";
import { FundSkeleton } from "@/components/app/skeletons";

export const metadata: Metadata = { title: "Add money" };

export default function FundPage() {
  return (
    <AppGate skeleton={<FundSkeleton />}>
      <Suspense fallback={<FundSkeleton />}>
        <FundScreen />
      </Suspense>
    </AppGate>
  );
}
