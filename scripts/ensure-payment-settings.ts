import * as db from "../src/db.js";

async function main() {
  const s = await db.getPaymentSettings(true);
  console.log({
    address: s.trc20_address,
    network: s.network_label,
    qr: s.qr_url.slice(0, 72) + "…",
  });
  console.log("OK — change wallet only in Supabase table payment_settings");
}

main().catch((e) => {
  console.error(e?.message || e);
  console.error("Run supabase/payment_settings.sql in Supabase SQL Editor first.");
  process.exit(1);
});
