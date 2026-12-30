import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { ALLOWED_MIME, safeFileName } from "@/lib/validation";
import { checkTraffic } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = await checkTraffic(`upload-sign:${ip}`, Number(process.env.PUBLIC_ORDER_RATE_LIMIT_PER_MINUTE || 10) * 10);
  if ("offline" in limit) return NextResponse.json({ error: "Service temporarily unavailable. Try again shortly." }, { status: 503 });
  if (!limit.ok) return NextResponse.json({ error: "Too many upload requests. Please wait and retry." }, { status: 429 });
  try {
    const body = await request.json();
    const shopSlug = String(body.shopSlug || "").trim();
    const name = String(body.name || "").slice(0, 180);
    const type = String(body.type || "");
    const size = Number(body.size);
    if (!shopSlug || !name || !ALLOWED_MIME.has(type) || !Number.isSafeInteger(size) || size < 1 || size > 100 * 1024 * 1024)
      return NextResponse.json({ error: "Invalid file details or file exceeds the 100 MB per-file limit." }, { status: 400 });
    const db = createAdminClient();
    const { data: shop } = await db.from("shops").select("id,portal_enabled").eq("slug", shopSlug).eq("active", true).eq("subscription", "active").or("valid_until.is.null,valid_until.gt." + new Date().toISOString()).single();
    if (!shop?.portal_enabled) return NextResponse.json({ error: "This shop is not accepting orders." }, { status: 404 });
    const path = `${shop.id}/incoming/${randomUUID()}-${safeFileName(name)}`;
    const { data, error } = await db.storage.from("print-documents").createSignedUploadUrl(path, { upsert: false });
    if (error || !data) throw error || new Error("Could not prepare secure upload.");
    return NextResponse.json({ path, token: data.token });
  } catch {
    return NextResponse.json({ error: "Could not prepare secure upload. Please retry." }, { status: 400 });
  }
}
