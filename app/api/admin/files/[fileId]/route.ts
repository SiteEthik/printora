import { NextRequest, NextResponse } from "next/server";
import { authError, requireShopMember } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ fileId: string }> },
) {
  try {
    const { fileId } = await params;
    const orderId = request.nextUrl.searchParams.get("order");
    if (!orderId) throw new Error("Order is required");
    const admin = createAdminClient();
    const { data: file } = await admin
      .from("order_files")
      .select(
        "id,shop_id,order_id,storage_path,original_name,print_orders!inner(delete_at)",
      )
      .eq("id", fileId)
      .eq("order_id", orderId)
      .single();
    if (!file) throw new Error("File not found");
    await requireShopMember(file.shop_id);
    const parent = Array.isArray(file.print_orders)
      ? file.print_orders[0]
      : file.print_orders;
    const ttl = parent?.delete_at
      ? Math.min(
          60,
          Math.floor((Date.parse(parent.delete_at) - Date.now()) / 1000),
        )
      : 60;
    if (!(ttl > 0))
      return NextResponse.json({ error: "Document expired" }, { status: 410 });
    const { data, error } = await admin.storage
      .from("print-documents")
      .createSignedUrl(
        file.storage_path,
        ttl,
        request.nextUrl.searchParams.has("preview")
          ? {}
          : { download: file.original_name },
      );
    if (error) throw error;
    return NextResponse.json({ url: data.signedUrl, expiresIn: ttl });
  } catch (e) {
    const x = authError(e);
    return NextResponse.json({ error: x.message }, { status: x.status });
  }
}
