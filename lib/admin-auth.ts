import { live } from "./access";
import { createAdminClient } from "./supabase/admin";
export async function identity() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email_confirmed_at || !user.email) throw Error("UNAUTHORIZED");
  const { data: role, error } = await supabase.rpc("platform_role");
  if (error) console.error("platform_role RPC failed", error.code);
  return {
    platformRoleUnavailable: Boolean(error),
    user,
    supabase,
    setup: !error && role === "setup",
    refresh: !error && role === "refresh",
    root: !error && role === "active",
    db: createAdminClient(),
  };
}
import { createClient } from "@/lib/supabase/server";

export async function requireShopMember(shopId?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email_confirmed_at || !shopId) throw new Error("UNAUTHORIZED");
  let query = supabase
    .from("shop_members")
    .select("shop_id,role")
    .eq("user_id", user.id)
    .eq("active", true);
  if (shopId) query = query.eq("shop_id", shopId);
  const { data } = await query.limit(1).single();
  const { data: shop } = await createAdminClient()
    .from("shops")
    .select("active,subscription,valid_until")
    .eq("id", shopId)
    .single();
  if (
    !live(shop) ||
    !data ||
    !["admin", "owner", "operator"].includes(data.role)
  )
    throw new Error("FORBIDDEN");
  return { user, membership: data, supabase };
}

export function authError(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed";
  if (message === "UNAUTHORIZED")
    return { message: "Sign in required.", status: 401 };
  if (message === "FORBIDDEN")
    return { message: "You do not have access to this shop.", status: 403 };
  return {
    message: "Check the details and refresh the page before retrying.",
    status: 400,
  };
}
