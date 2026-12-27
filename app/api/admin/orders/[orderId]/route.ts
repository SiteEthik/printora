import { authError, requireShopMember } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { editQuote } from "@/lib/order-edit";
type Context = { params: Promise<{ orderId: string }> };
function conflict(error: string) {
  return Response.json({ error }, { status: 409 });
}
function failure(e: unknown) {
  const x = authError(e);
  return Response.json({ error: x.message }, { status: x.status });
}
async function access({ params }: Context) {
  const { orderId: id } = await params;
  const db = createAdminClient();
  const { data: o } = await db
    .from("print_orders")
    .select(
      "shop_id,status,updated_at,public_id,order_files(page_count,storage_path),print_jobs(status),payments_or_bills(id)",
    )
    .eq("id", id)
    .single();
  if (!o) throw Error();
  const { user, membership } = await requireShopMember(o.shop_id);
  const shop_id = o.shop_id;
  const audit = async (action: string, metadata: object) =>
    await db
      .from("audit_logs")
      .insert({
        shop_id,
        actor_user_id: user.id,
        action: "order." + action,
        entity_type: "print_order",
        entity_id: id,
        metadata,
      });
  return { db, o, id, shop_id, user, membership, audit };
}
export async function PATCH(request: Request, ctx: Context) {
  try {
    const { db, o, id, shop_id, user, audit } = await access(ctx);
    const body = await request.json();
    const { status, reason } = body;
    const editable = ["pending", "failed"].includes(o.status);
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.settings !== undefined) {
      if (!editable || o.updated_at !== body.version)
        return conflict("Order changed. Close this form and refresh.");
      if (
        typeof body.instructions !== "string" ||
        body.instructions.length > 500
      )
        return conflict("Check instructions.");
      const { data: rates, error } = await db
        .from("pricing_rules")
        .select("*")
        .eq("shop_id", shop_id)
        .eq("service_type", "printing")
        .eq("paper_type", "standard")
        .eq("active", true);
      if (error) throw error;
      let quote;
      try {
        quote = editQuote(body.settings, o.order_files, rates);
      } catch {
        return conflict(
          "Check pages and active prices. Refresh before editing again.",
        );
      }
      if (quote.estimated_amount !== body.estimate)
        return conflict("Price changed. Close and refresh to review.");
      Object.assign(patch, quote, {
        special_instructions: body.instructions.trim() || null,
      });
    } else if (
      status === "cancelled" &&
      editable &&
      typeof reason === "string" &&
      reason.trim()
    ) {
      Object.assign(patch, {
        status,
        cancelled_at: patch.updated_at,
        cancellation_reason: reason.trim(),
      });
    } else if (
      status === "completed" &&
      o.status === "printing" &&
      o.print_jobs.some((j) => j.status === "spooled")
    ) {
      Object.assign(patch, { status, completed_at: patch.updated_at });
    } else
      return conflict(
        "Action unavailable. Refresh and check the order status.",
      );
    const { data: changed, error } = await db
      .from("print_orders")
      .update(patch)
      .eq("shop_id", shop_id)
      .eq("id", id)
      .eq("updated_at", o.updated_at)
      .eq("status", o.status)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!changed) return conflict("Order changed. Refresh first.");
    if (patch.status)
      await db
        .from("order_status_history")
        .insert({
          shop_id,
          order_id: id,
          from_status: o.status,
          to_status: status,
          changed_by: user.id,
          note: String(reason || ""),
        });
    await audit(
      patch.status ? status : "edited",
      patch.status ? { reason } : { estimate: patch.estimated_amount },
    );
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
export async function DELETE(request: Request, ctx: Context) {
  try {
    const { db, o, id, shop_id, membership, audit } = await access(ctx);
    if (!["owner", "admin"].includes(membership.role)) throw Error("FORBIDDEN");
    if (
      o.status !== "cancelled" ||
      request.headers.get("x-confirm-order") !== o.public_id ||
      o.print_jobs.some((j) => j.status !== "failed") ||
      o.payments_or_bills.length
    )
      return conflict(
        "Only cancelled, unbilled orders without active jobs can be deleted.",
      );
    const paths = o.order_files.map((f) => f.storage_path);
    if (
      paths.some(
        (path) =>
          !path.startsWith(shop_id + "/" + id + "/") || path.includes("../"),
      )
    )
      throw Error();
    if (paths.length) {
      const { error } = await db.storage.from("print-documents").remove(paths);
      if (error)
        return conflict("Document removal failed. Refresh and retry deletion.");
    }
    if (o.print_jobs.length) {
      const { error } = await db
        .from("print_jobs")
        .delete()
        .eq("shop_id", shop_id)
        .eq("order_id", id)
        .eq("status", "failed");
      if (error) throw error;
    }
    const { error } = await db
      .from("print_orders")
      .delete()
      .eq("shop_id", shop_id)
      .eq("id", id)
      .eq("status", "cancelled")
      .select("id")
      .single();
    if (error) throw error;
    await audit("deleted", {
      files: paths.length,
      failedJobs: o.print_jobs.length,
    });
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
