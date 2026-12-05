import { NextResponse } from "next/server";
import { setPortalSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!username || !password) {
      return NextResponse.json({ ok: false, error: "Username and password required" }, { status: 400 });
    }
    const sb = supabaseAdmin();
    const { data, error } = await sb
      .from("customer_accounts")
      .select("telegram_id,username,password")
      .eq("username", username)
      .maybeSingle();
    if (error) {
      return NextResponse.json(
        {
          ok: false,
          error: error.message.includes("customer_accounts")
            ? "Run supabase/ESSENTIAL.sql in Supabase SQL Editor, then retry."
            : error.message,
        },
        { status: 500 },
      );
    }
    // Plaintext password compare (admin can see same value in console)
    if (!data || String(data.password || "") !== password) {
      return NextResponse.json({ ok: false, error: "Invalid login" }, { status: 401 });
    }
    await setPortalSession({
      telegramId: Number(data.telegram_id),
      username: String(data.username),
    });
    return NextResponse.json({ ok: true, username: data.username });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Login failed" },
      { status: 500 },
    );
  }
}
