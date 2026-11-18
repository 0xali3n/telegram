import { NextResponse } from "next/server";
import { resumeChannel, ApiError } from "@/lib/api";

export async function POST(
  _request: Request,
  context: { params: Promise<{ chatId: string }> }
) {
  try {
    const { chatId } = await context.params;
    const id = Number(chatId);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ error: "Invalid chat id" }, { status: 400 });
    }
    return NextResponse.json(await resumeChannel(id));
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
