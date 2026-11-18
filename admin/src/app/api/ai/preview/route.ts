import { NextRequest, NextResponse } from "next/server";
import { apiBaseUrl, getAdminToken } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const token = await getAdminToken();
  if (!token) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const res = await fetch(`${apiBaseUrl()}/admin/ai/preview`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "X-Admin-Token": token,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return NextResponse.json(
      { error: data.detail || data.error || "Preview failed" },
      { status: res.status }
    );
  }
  return NextResponse.json(data);
}
