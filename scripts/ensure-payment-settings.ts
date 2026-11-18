import * as db from "../src/db.js";

async function main() {
  const before = await db.getPaymentSettings(true);
  console.log("current:", {
    address: before.trc20_address,
    network: before.network_label,
    qr: before.qr_url.slice(0, 64) + "…",
  });
  try {
    const saved = await db.updatePaymentSettings({
      trc20_address: before.trc20_address,
      network_label: before.network_label,
      qr_image_url: before.qr_image_url,
    });
    console.log("upsert_ok:", saved.trc20_address);
  } catch (e: any) {
    console.error("NEED_SQL: run supabase/payment_settings.sql in Supabase SQL Editor");
    console.error(e?.message || e);
    process.exit(1);
  }
}

main();
