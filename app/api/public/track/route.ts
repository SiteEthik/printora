import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkTraffic } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = await checkTraffic(`track:${ip}`, 20);
  if ("offline" in limit)
    return NextResponse.json(
      { error: "Service temporarily unavailable. Try again shortly." },
      { status: 503 },
    );
  if (!limit.ok)
    return NextResponse.json(
      { error: "Too many attempts. Try again shortly." },
      { status: 429 },
    );
  const { orderId, accessCode } = await request.json().catch(() => ({}));
  if (typeof orderId !== "string" || typeof accessCode !== "string")
    return NextResponse.json(
      { error: "Order ID and tracking code are required." },
      { status: 400 },
    );
  const hash = createHash("sha256")
    .update(
      `${orderId.trim().toUpperCase()}:${accessCode.trim().toUpperCase()}`,
    )
    .digest("hex");
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("print_orders")
    .select(
      "public_id,status,created_at,estimated_amount,final_amount,completed_at,shops(name)",
    )
    .eq("public_id", orderId.trim().toUpperCase())
    .eq("verification_hash", hash)
    .maybeSingle();
  if (!data)
    return NextResponse.json(
      { error: "Order not found or tracking code is incorrect." },
      { status: 404 },
    );
  return NextResponse.json({ order: data });
}
