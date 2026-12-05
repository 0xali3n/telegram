import { randomInt } from "node:crypto";
import {
  USDT_TRC20_CONTRACT,
  makeUniqueUsdtAmountBrowser,
  tronUsdtQrPayload,
} from "@/lib/checkoutAmountBrowser";

export { USDT_TRC20_CONTRACT, makeUniqueUsdtAmountBrowser, tronUsdtQrPayload };

/** USDT has 6 decimals; we use 4 visible places for unique matching. */
export function makeUniqueUsdtAmount(baseDollars: number): string {
  const base = Math.round(baseDollars);
  if (base <= 0) throw new Error("Invalid base amount");
  const frac = randomInt(1, 10000); // 0.0001 … 0.9999
  return (base + frac / 10000).toFixed(4);
}
