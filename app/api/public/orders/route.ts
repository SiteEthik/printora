import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { createHash, randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateEstimate, printerRange } from "@/lib/pricing";
import {
  ALLOWED_MIME,
  customerSchema,
  hasAllowedMagic,
  printSettingsSchema,
  safeFileName,
} from "@/lib/validation";
import { checkTraffic } from "@/lib/rate-limit";
import type { OrderFileInput } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = await checkTraffic(
    `order:${ip}`,
    Number(process.env.PUBLIC_ORDER_RATE_LIMIT_PER_MINUTE || 10),
  );
  if ("offline" in limit)
    return NextResponse.json(
      { error: "Service temporarily unavailable. Try again shortly." },
      { status: 503 },
    );
  if (!limit.ok)
    return NextResponse.json(
      { error: "Too many requests. Please wait one minute." },
      { status: 429 },
    );
  try {
    const body = await request.json();
    const shopSlug = String(body.shopSlug || "").trim();
    const idempotencyKey = request.headers.get("idempotency-key");
    if (!idempotencyKey || !/^[a-f0-9-]{20,64}$/i.test(idempotencyKey))
      return NextResponse.json({ error: "Invalid submission token." }, { status: 400 });
    const settings = printSettingsSchema.parse(body.settings || {});
    const customer = customerSchema.parse(body.customer || {});
    const files = Array.isArray(body.files) ? body.files : [];
    if (!files.length || files.length > 10)
      return NextResponse.json({ error: "Upload between 1 and 10 files." }, { status: 400 });
    const maxBytes = Number(process.env.MAX_UPLOAD_BYTES || 100 * 1024 * 1024);
    if (files.some((f: any) => !f || typeof f.path !== "string" || typeof f.name !== "string" || !ALLOWED_MIME.has(f.type) || !Number.isInteger(f.size) || f.size < 1 || f.size > maxBytes) || files.reduce((n: number, f: any) => n + (Number(f?.size) || 0), 0) > maxBytes)
      return NextResponse.json({ error: "Upload limit is 100 MB total. Remove or reduce files and try again." }, { status: 413 });
    const supabase = createAdminClient();
    const { data: shop } = await supabase.from("shops").select("id,portal_enabled").eq("slug", shopSlug).eq("active", true).eq("subscription", "active").or("valid_until.is.null,valid_until.gt." + new Date().toISOString()).single();
    if (!shop?.portal_enabled)
      return NextResponse.json({ error: "This shop is not accepting orders." }, { status: 404 });
    if (files.some((f: any) => !f.path.startsWith(`${shop.id}/incoming/`)))
      return NextResponse.json({ error: "Invalid uploaded file reference." }, { status: 400 });
    const { data: existing } = await supabase.from("print_orders").select("public_id").eq("shop_id", shop.id).eq("idempotency_key", idempotencyKey).maybeSingle();
    if (existing)
      return NextResponse.json({ error: "This order was already submitted. Use the Order ID shown on the original confirmation.", orderId: existing.public_id }, { status: 409 });
    const parsed: Array<{ path: string; meta: OrderFileInput }> = [];
    for (const item of files) {
      const { data: stored, error: downloadError } = await supabase.storage.from("print-documents").download(item.path);
      if (downloadError || !stored) throw new Error(`${item.name}: uploaded file could not be verified.`);
      const bytes = new Uint8Array(await stored.arrayBuffer());
      if (bytes.byteLength !== item.size || !hasAllowedMagic(bytes, item.type)) throw new Error(`${item.name}: file content or size could not be verified.`);
      let pageCount = 1;
      if (item.type === "application/pdf") {
        try { pageCount = (await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false })).getPageCount(); }
        catch { throw new Error(`${item.name}: corrupted or password-protected PDF.`); }
      } else await sharp(bytes, { limitInputPixels: 40000000, failOn: "error" }).resize(1, 1).toBuffer();
      if (pageCount < 1 || pageCount > 2000) throw new Error(`${item.name}: unsupported page count.`);
      parsed.push({ path: item.path, meta: { name: safeFileName(item.name), size: item.size, type: item.type, pageCount } });
    }
    const { data: rules } = await supabase
      .from("pricing_rules")
      .select(
        "id,paper_size,print_mode,paper_side,price_per_page,duplex_multiplier,active",
      )
      .eq("shop_id", shop.id)
      .eq("service_type", "printing")
      .eq("paper_type", "standard")
      .eq("active", true);
    const estimate = calculateEstimate(
      parsed.map((item) => item.meta),
      settings,
      rules ?? [],
    );
    if (String(body.amount) !== String(estimate.amount))
      return NextResponse.json(
        { error: "Price changed. Refresh the portal and review the new rate." },
        { status: 409 },
      );
    settings.pageRange = printerRange(
      settings.pageRange,
      parsed[0].meta.pageCount,
    );
    const publicId = `SP-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const accessCode = randomBytes(4).toString("hex").toUpperCase();
    const verificationHash = createHash("sha256")
      .update(`${publicId}:${accessCode}`)
      .digest("hex");
    const { data: order, error: orderError } = await supabase
      .from("print_orders")
      .insert({
        shop_id: shop.id,
        public_id: publicId,
        status: "submitted",
        customer_name: customer.name || null,
        customer_mobile: customer.mobile || null,
        verification_hash: verificationHash,
        settings,
        special_instructions: customer.instructions || null,
        estimated_amount: estimate.amount,
        pricing_rule_id: estimate.ruleId,
        total_pages: estimate.selectedPages,
        idempotency_key: idempotencyKey,
      })
      .select("id")
      .single();
    if (orderError || !order)
      throw orderError || new Error("Could not create order");
    const uploaded: string[] = [];
    try {
      for (const item of parsed) {
        const storagePath = item.path;
        uploaded.push(storagePath);
        const { error: fileError } = await supabase.from("order_files").insert({
          order_id: order.id,
          shop_id: shop.id,
          storage_path: storagePath,
          original_name: item.meta.name,
          mime_type: item.meta.type,
          size_bytes: item.meta.size,
          page_count: item.meta.pageCount,
          scan_status: "pending",
        });
        if (fileError) throw fileError;
      }
      const { error: release } = await supabase
        .from("print_orders")
        .update({ status: "pending" })
        .eq("id", order.id)
        .eq("status", "submitted")
        .select("id")
        .single();
      if (release) throw release;
      await supabase.from("order_status_history").insert({
        order_id: order.id,
        shop_id: shop.id,
        from_status: null,
        to_status: "pending",
        note: "Customer submitted order",
      });
    } catch (error) {
      const { data: removed } = await supabase
        .from("print_orders")
        .delete()
        .eq("id", order.id)
        .eq("status", "submitted")
        .select("id");
      if (removed?.length && uploaded.length)
        await supabase.storage.from("print-documents").remove(uploaded);

      throw error;
    }
    return NextResponse.json(
      { orderId: publicId, accessCode },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not submit the order.";
    return NextResponse.json(
      {
        error: message.includes("duplicate key")
          ? "This request was already submitted."
          : "Check your files, phone number and page range, then retry.",
      },
      { status: 400 },
    );
  }
}
