import type { Metadata } from "next";
import WalletScreen from "@/components/app/screens/Wallet";
import { AppGate } from "@/components/app/AppShell";
import { WalletSkeleton } from "@/components/app/skeletons";

export const metadata: Metadata = { title: "Wallet" };

export default function WalletPage() {
  return (
    <AppGate skeleton={<WalletSkeleton />}>
      <WalletScreen />
    </AppGate>
  );
}
