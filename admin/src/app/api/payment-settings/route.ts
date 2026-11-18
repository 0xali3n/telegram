import { NextResponse } from "next/server";
import { updatePaymentSettings, ApiError } from "@/lib/api";

export async function PUT(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const data = await updatePaymentSettings({
      trc20_address: String(body.trc20_address || ""),
      network_label: body.network_label,
      qr_image_url: body.qr_image_url === undefined ? undefined : body.qr_image_url || null,
    });
    return NextResponse.json(data);
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
