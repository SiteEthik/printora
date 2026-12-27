import { ready } from "@/lib/order-edit";
import { NextRequest, NextResponse } from "next/server";
import { authError, requireShopMember } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { printSettingsSchema } from "@/lib/validation";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
) {
  try {
    const { orderId } = await params;
    const idempotency = request.headers.get("idempotency-key");
    if (!idempotency) throw new Error("Idempotency key is required");
    const body = await request.json();
    const settings = printSettingsSchema.parse(body.settings);
    const admin = createAdminClient();
    const { data: order } = await admin
      .from("print_orders")
      .select("id,shop_id,status,delete_at")
      .eq("id", orderId)
      .single();
    if (!order) throw new Error("Order not found");
    const { user } = await requireShopMember(order.shop_id);
    const reprint = body.reprint === true;
    if (order.delete_at && Date.parse(order.delete_at) <= Date.now())
      return NextResponse.json(
        { error: "Document expired. Upload again." },
        { status: 410 },
      );
    if (
      !(reprint ? ["completed", "printing"] : ["pending", "failed"]).includes(
        order.status,
      )
    )
      throw new Error(`Cannot print a ${order.status} order`);
    const { data: printer } = await admin
      .from("printers")
      .select(
        "id,shop_id,available,online,last_seen_at,printer_devices!inner(active)",
      )
      .eq("printer_devices.active", true)
      .eq("id", body.printerId)
      .eq("shop_id", order.shop_id)
      .single();
    if (!printer || !ready(printer))
      return NextResponse.json(
        {
          error:
            "Printer disconnected or disabled. Start the bridge and refresh.",
        },
        { status: 409 },
      );
    const { data: active } = await admin
      .from("print_jobs")
      .select("id,status")
      .eq("order_id", orderId)
      .in("status", ["queued", "claimed", "downloading", "spooling"])
      .maybeSingle();
    if (active)
      return NextResponse.json(
        { error: `An active print job already exists (${active.status}).` },
        { status: 409 },
      );
    const { data: job, error } = await admin
      .from("print_jobs")
      .insert({
        shop_id: order.shop_id,
        order_id: orderId,
        printer_id: printer.id,
        requested_by: user.id,
        status: "queued",
        is_reprint: reprint,
        settings,
        idempotency_key: idempotency,
      })
      .select("id")
      .single();
    if (error)
      return NextResponse.json(
        {
          error:
            "Queue request could not be confirmed. Refresh and check the order and printer before retrying.",
        },
        { status: 409 },
      );
    await admin.from("order_status_history").insert({
      shop_id: order.shop_id,
      order_id: orderId,
      from_status: order.status,
      to_status: reprint ? order.status : "printing",
      changed_by: user.id,
      note: `${reprint ? "Reprint" : "Print"} job ${job.id} queued`,
    });
    return NextResponse.json({ jobId: job.id }, { status: 201 });
  } catch (e) {
    const x = authError(e);
    return NextResponse.json({ error: x.message }, { status: x.status });
  }
}
