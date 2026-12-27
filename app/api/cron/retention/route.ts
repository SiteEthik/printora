import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`
  )
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const cutoff = new Date().toISOString();
  const { data, error } = await admin
    .from("order_files")
    .select("id,storage_path,print_orders!inner(delete_at,status)")
    .lte("print_orders.delete_at", cutoff)
    .in("print_orders.status", ["completed", "cancelled", "failed", "printing"])
    .limit(500);
  const fail = () =>
    NextResponse.json(
      { error: "Cleanup failed. Retry required." },
      { status: 500 },
    );
  if (error) return fail();
  if (!data?.length) return NextResponse.json({ removed: 0 });
  const result = await admin.storage
    .from("print-documents")
    .remove(data.map((f) => f.storage_path));
  if (result.error) return fail();
  const deleted = await admin
    .from("order_files")
    .delete()
    .in(
      "id",
      data.map((f) => f.id),
    );
  if (deleted.error) return fail();
  return NextResponse.json({ removed: data.length });
}
