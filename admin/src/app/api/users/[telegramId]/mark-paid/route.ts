import { NextResponse } from "next/server";
import { markUserPaid, ApiError } from "@/lib/api";

export async function POST(
  _request: Request,
  context: { params: Promise<{ telegramId: string }> }
) {
  try {
    const { telegramId } = await context.params;
    const id = Number(telegramId);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ error: "Invalid telegram id" }, { status: 400 });
    }
    const data = await markUserPaid(id);
    return NextResponse.json(data);
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
