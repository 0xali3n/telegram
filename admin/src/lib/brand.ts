export const BRAND = {
  name: "TG Protection",
  short: "TG",
  tagline: "Protect your channel. Stay online.",
  registerUrl: "/register",
  contactTelegramUrl: "https://t.me/protect_ur_tg",
  contactTelegramLabel: "Contact us on Telegram",
  contactUsername: "protect_ur_tg",
  botUsername: "Ind_ProtectionBot",
  landingUrl: process.env.NEXT_PUBLIC_LANDING_URL || "http://127.0.0.1:3001",
  portalUrl: process.env.NEXT_PUBLIC_PORTAL_URL || "http://127.0.0.1:3002",
  adminUrl: process.env.NEXT_PUBLIC_ADMIN_URL || "http://127.0.0.1:3000",
} as const;

export type PlanCode = "1ch" | "3ch" | "5ch" | "10ch" | "custom";

export const PLANS = [
  {
    code: "1ch" as const,
    name: "1 Channel",
    price: "$249",
    amount: 249,
    channels: 1,
    period: "/ 30 days",
    detail: "One live channel under protection.",
    highlight: false,
    cta: "Get access →",
  },
  {
    code: "3ch" as const,
    name: "3 Channels",
    price: "$699",
    amount: 699,
    channels: 3,
    period: "/ 30 days",
    detail: "Best for operators running a small network.",
    highlight: true,
    cta: "Get access →",
  },
  {
    code: "5ch" as const,
    name: "5 Channels",
    price: "$999",
    amount: 999,
    channels: 5,
    period: "/ 30 days",
    detail: "More coverage for growing operators.",
    highlight: false,
    cta: "Get access →",
  },
  {
    code: "10ch" as const,
    name: "10 Channels",
    price: "$1,799",
    amount: 1799,
    channels: 10,
    period: "/ 30 days",
    detail: "Full coverage. Same clean workflow.",
    highlight: false,
    cta: "Get access →",
  },
] as const;

export const CUSTOM_PLAN = {
  code: "custom" as const,
  name: "Custom",
  price: "Flexible",
  amount: 0,
  channels: 0,
  period: "/ 30 days",
  detail: "Choose how many channels you need. Price updates automatically.",
  highlight: false,
  cta: "Get access →",
} as const;

export function priceForChannels(n: number): number {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return 0;
  if (count === 1) return 249;
  if (count <= 3) return 699;
  if (count <= 5) return 999;
  if (count <= 10) return 1799;
  return 180 * count;
}

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}
