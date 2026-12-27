import { NextRequest, NextResponse } from "next/server";
import { authError, requireShopMember } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { z } from "zod";

const schema = z.object({
  id: z.string().uuid().optional(),
  shopId: z.string().uuid(),
  paper_size: z.enum(["A4", "A3", "A5", "Legal", "Letter"]),
  print_mode: z.enum(["bw", "color"]),
  paper_side: z.enum(["single", "double"]),
  price_per_page: z.coerce.number().min(0).max(100000),
  duplex_multiplier: z.coerce.number().positive().max(10).default(1),
  active: z.boolean().default(true),
});
async function adminFor(shopId: string) {
  const auth = await requireShopMember(shopId);
  if (!["owner", "admin"].includes(auth.membership.role))
    throw new Error("FORBIDDEN");
  return auth;
}
export async function POST(request: NextRequest) {
  try {
    const input = schema.parse(await request.json());
    const { user } = await adminFor(input.shopId);
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("pricing_rules")
      .insert({
        shop_id: input.shopId,
        paper_size: input.paper_size,
        print_mode: input.print_mode,
        paper_side: input.paper_side,
        price_per_page: input.price_per_page,
        duplex_multiplier: input.duplex_multiplier,
        active: input.active,
        service_type: "printing",
        paper_type: "standard",
      })
      .select()
      .single();
    if (error) throw error;
    await admin
      .from("audit_logs")
      .insert({
        shop_id: input.shopId,
        actor_user_id: user.id,
        action: "pricing.create",
        entity_type: "pricing_rule",
        entity_id: data.id,
        metadata: input,
      });
    return NextResponse.json({ rule: data }, { status: 201 });
  } catch (e) {
    const x = authError(e);
    return NextResponse.json({ error: x.message }, { status: x.status });
  }
}
export async function PATCH(request: NextRequest) {
  try {
    const input = schema.parse(await request.json());
    if (!input.id) throw new Error("Rule ID required");
    const { user } = await adminFor(input.shopId);
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("pricing_rules")
      .update({
        paper_size: input.paper_size,
        print_mode: input.print_mode,
        paper_side: input.paper_side,
        price_per_page: input.price_per_page,
        duplex_multiplier: input.duplex_multiplier,
        active: input.active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.id)
      .eq("shop_id", input.shopId)
      .select()
      .single();
    if (error) throw error;
    await admin
      .from("audit_logs")
      .insert({
        shop_id: input.shopId,
        actor_user_id: user.id,
        action: "pricing.update",
        entity_type: "pricing_rule",
        entity_id: input.id,
        metadata: input,
      });
    return NextResponse.json({ rule: data });
  } catch (e) {
    const x = authError(e);
    return NextResponse.json({ error: x.message }, { status: x.status });
  }
}
export async function DELETE(request: NextRequest) {
  try {
    const { id, shopId } = await request.json();
    const { user } = await adminFor(shopId);
    const admin = createAdminClient();
    const { error } = await admin
      .from("pricing_rules")
      .delete()
      .eq("id", id)
      .eq("shop_id", shopId);
    if (error) throw error;
    await admin
      .from("audit_logs")
      .insert({
        shop_id: shopId,
        actor_user_id: user.id,
        action: "pricing.delete",
        entity_type: "pricing_rule",
        entity_id: id,
      });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const x = authError(e);
    return NextResponse.json({ error: x.message }, { status: x.status });
  }
}
