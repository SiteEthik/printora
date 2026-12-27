import { NextRequest, NextResponse } from "next/server";
import { authError, requireShopMember } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { z } from "zod";
const schema = z.object({
  shopId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(500).nullable(),
  phone: z.string().trim().max(30).nullable(),
  portal_enabled: z.boolean(),
  retention_minutes: z.coerce.number().int().min(1).max(129600),
});
export async function PATCH(request: NextRequest) {
  try {
    const input = schema.parse(await request.json());
    const { user, membership } = await requireShopMember(input.shopId);
    if (!["owner", "admin"].includes(membership.role))
      throw new Error("FORBIDDEN");
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("shops")
      .update({
        name: input.name,
        address: input.address || null,
        phone: input.phone || null,
        portal_enabled: input.portal_enabled,
        retention_minutes: input.retention_minutes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.shopId)
      .select("id,name,address,phone,portal_enabled,retention_minutes")
      .single();
    if (error) throw error;
    await admin
      .from("audit_logs")
      .insert({
        shop_id: input.shopId,
        actor_user_id: user.id,
        action: "shop.update",
        entity_type: "shop",
        entity_id: input.shopId,
        metadata: input,
      });
    return NextResponse.json({ shop: data });
  } catch (e) {
    const x = authError(e);
    return NextResponse.json({ error: x.message }, { status: x.status });
  }
}
