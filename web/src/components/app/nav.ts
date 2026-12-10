import type { IconName } from "../icons";

/* App navigation model, shared by the sidebar, the mobile menu, the top bar and search. */

export interface NavItem {
  href: string;
  label: string;
  /** One plain-English line: shown in collapsed-sidebar tooltips and in search. */
  hint: string;
  icon: IconName;
  /** Extra words people might search for. */
  keywords?: string;
}

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Money",
    items: [
      { href: "/app", label: "Home", hint: "Balance and recent activity", icon: "home", keywords: "dashboard overview balance" },
      { href: "/app/wallet", label: "Wallet", hint: "Balance, receive, activity", icon: "wallet", keywords: "balance receive deposit qr address activity history" },
      { href: "/app/fund", label: "Add money", hint: "Pay naira, get USDC", icon: "plus", keywords: "top up topup fund deposit buy naira ngn card paystack" },
      { href: "/app/send", label: "Send", hint: "To a bank or a wallet", icon: "send", keywords: "transfer pay bank naira ngn crypto usdc person friend" },
      { href: "/app/pay/invoice", label: "Pay invoice", hint: "Paste it, we fill it in", icon: "file", keywords: "bill upload ai invoice" },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = {
  href: "/app/settings",
  label: "Settings",
  hint: "Wallet, privacy, recipients",
  icon: "settings",
  keywords: "preferences recipients privacy hide",
};

export const ALL_ITEMS: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];

/** The most specific nav entry for the current path. */
export function activeItem(pathname: string | null): NavItem | null {
  if (!pathname) return null;
  const matches = ALL_ITEMS.filter((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));
  return matches.sort((x, y) => y.href.length - x.href.length)[0] ?? null;
}
