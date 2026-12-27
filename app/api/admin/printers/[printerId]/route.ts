import { NextRequest, NextResponse } from "next/server";
import { authError, requireShopMember } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ printerId: string }> },
) {
  try {
    const { printerId } = await params;
    const { available, isDefault } = await request.json();
    const admin = createAdminClient();
    const { data: printer } = await admin
      .from("printers")
      .select("id,shop_id")
      .eq("id", printerId)
      .single();
    if (!printer) throw new Error("Printer not found");
    const { user, membership } = await requireShopMember(printer.shop_id);
    if (!["owner", "admin"].includes(membership.role))
      throw new Error("FORBIDDEN");
    if (isDefault) {
      await admin
        .from("printers")
        .update({ is_default: false })
        .eq("shop_id", printer.shop_id);
    }
    const { data, error } = await admin
      .from("printers")
      .update({
        available: Boolean(available),
        is_default: Boolean(isDefault),
        updated_at: new Date().toISOString(),
      })
      .eq("id", printerId)
      .select()
      .single();
    if (error) throw error;
    await admin
      .from("audit_logs")
      .insert({
        shop_id: printer.shop_id,
        actor_user_id: user.id,
        action: "printer.update",
        entity_type: "printer",
        entity_id: printerId,
        metadata: { available, isDefault },
      });
    return NextResponse.json({ printer: data });
  } catch (e) {
    const x = authError(e);
    return NextResponse.json({ error: x.message }, { status: x.status });
  }
}
