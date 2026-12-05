export const BRAND = {
  name: "TG Protection",
  short: "TG",
  tagline: "Protect your channel. Stay online.",
  /** Checkout entry — step 1 of access flow */
  registerUrl: "/register",
  /** Support / sales — open a chat with the live bot */
  contactTelegramUrl: "https://t.me/Ind_ProtectionBot",
  contactTelegramLabel: "Contact us on Telegram",
  botUsername: "Ind_ProtectionBot",
  landingUrl: process.env.NEXT_PUBLIC_LANDING_URL || "http://127.0.0.1:3001",
  portalUrl: process.env.NEXT_PUBLIC_PORTAL_URL || "http://127.0.0.1:3002",
  adminUrl: process.env.NEXT_PUBLIC_ADMIN_URL || "http://127.0.0.1:3000",
} as const;

export type PlanCode = "1ch" | "3ch" | "10ch" | "custom";

export const PLANS = [
  {
    code: "1ch" as const,
    name: "1 Channel",
    price: "$250",
    amount: 250,
    channels: 1,
    period: "/ 30 days",
    detail: "One live channel under protection.",
    highlight: false,
    cta: "Get access →",
  },
  {
    code: "3ch" as const,
    name: "3 Channels",
    price: "$500",
    amount: 500,
    channels: 3,
    period: "/ 30 days",
    detail: "Best for operators running a small network.",
    highlight: true,
    cta: "Get access →",
  },
  {
    code: "10ch" as const,
    name: "10 Channels",
    price: "$1,000",
    amount: 1000,
    channels: 10,
    period: "/ 30 days",
    detail: "More coverage. Same clean workflow.",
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

/** Price from channel count — matches published tiers, then $100/ch beyond 10. */
export function priceForChannels(n: number): number {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return 0;
  if (count === 1) return 250;
  if (count <= 3) return 500;
  if (count <= 10) return 1000;
  return 100 * count;
}

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

/** High-level benefits only — no method / backend detail. */
export const INCLUDED = [
  "Added protection on every post",
  "Secure conversion of normal posts",
  "Ban-aware channel shield",
  "Private message security layer",
  "Always-on protection bot",
  "Private / invite channel ready",
  "Secure payment · Telegram access",
  "30-day renewals · multi-channel plans",
] as const;

export const FAQ = [
  {
    q: "How do I start?",
    a: "Pick a plan, pay on the website. After approval you get portal login on Telegram. Then connect private channels from the portal — no channel link at checkout.",
  },
  {
    q: "What does protection do?",
    a: "You post like normal. We convert and secure the feed so the channel stays looking legitimate and better protected from ban and report risk. We don’t publish the full method.",
  },
  {
    q: "Will my posts still look normal?",
    a: "Yes. The goal is a clean, professional sports & news feed — secured in the background without changing how you work day to day.",
  },
  {
    q: "Do you change my post text?",
    a: "No. Your post stays as you wrote it — we convert and secure how it appears in the channel. Method stays private.",
  },
  {
    q: "How does payment work?",
    a: "After register, you get payment instructions. Once confirmed, portal login details go to the Telegram you provided.",
  },
  {
    q: "Private channels supported?",
    a: "Yes — most customers use private channels. Portal: prepare a slot → add the bot as admin (Post + Delete) → we lock the real chat ID. Public @username is optional.",
  },
  {
    q: "How do I contact you?",
    a: "Message @Ind_ProtectionBot on Telegram — use Contact us on Telegram on this site.",
  },
] as const;

export const NAV_LINKS = [
  { href: "#product", label: "Product" },
  { href: "#story", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
  { href: "#contact", label: "Contact" },
] as const;
