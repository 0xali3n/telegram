import { NextResponse } from "next/server";
import { revokeChannel } from "@/lib/api";
import { ApiError } from "@/lib/api";

export async function POST(
  _request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  try {
    const { chatId } = await context.params;
    const id = Number(chatId);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ ok: false, error: "Bad chat id" }, { status: 400 });
    }
    const data = await revokeChannel(id);
    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status }
      );
    }
    return NextResponse.json({ ok: false, error: "Revoke failed" }, { status: 500 });
  }
}
