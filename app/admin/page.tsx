import { redirect } from "next/navigation";
import { identity } from "@/lib/admin-auth";
import { live } from "@/lib/access";
import AdminDashboard from "./dashboard";
import Stores, { PendingDashboard } from "./stores";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ store?: string; view?: string }>;
}) {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    !process.env.SUPABASE_SECRET_KEY
  )
    return (
      <main className="shell pt-12">
        <h1>Store setup incomplete</h1>
        <p className="notice">
          The site owner needs to connect Supabase in Vercel and redeploy.
        </p>
      </main>
    );
  const auth = await identity().catch((err) =>
    err.message === "UNAUTHORIZED" ? null : undefined,
  );
  if (auth === null)
    redirect(
      (await searchParams).view === "create"
        ? "/admin/login?create=1"
        : (await searchParams).view === "owner" || (await searchParams).view === "stores" || (await searchParams).store ? "/admin/login?portal=owner" : "/admin/login",
    );
  if (!auth)
    return (
      <p className="notice">
        Set the Supabase project URL, public key and server secret, then
        restart.
      </p>
    );
  const { user, root, db } = auth;
  const { store, view } = await searchParams;
  const security = auth.setup || auth.refresh;
  if (!store && !view) {
    if (security) redirect("/admin/security");
    if (root) redirect("/super-admin");
    redirect("/store-owner");
  }
  if (view === "platform") redirect("/super-admin");
  const { data: members, error } = await db
    .from("shop_members")
    .select("shop_id,role")
    .eq("user_id", user.id)
    .eq("active", true);
  if (error) throw error;
  const member = members?.find((m) => m.shop_id === store);
  const q = db
    .from("shops")
    .select("*")
    .order("created_at", { ascending: false })
    .in("id", members?.map((m) => m.shop_id) ?? []);
  const { data: list, error: problem } =
    members?.length
      ? await q
      : { data: [], error: null };
  if (problem) throw problem;
  if (
    !store &&
    view === "owner" &&
    list?.length === 1 &&
    (live(list[0]) || list[0].subscription === "pending")
  )
    redirect("/store-owner?store=" + list[0].id);
  const shop = list?.find((s) => s.id === store);
  if (member && shop?.subscription === "pending" && !view)
    return <PendingDashboard name={shop.name} slug={shop.slug} />;
  if (!member || !shop || !live(shop))
    return (
      <Stores
        security={security}
        root={root}
        platform={false}
        create={view === "create"}
        shops={list ?? []}
      />
    );
  const [orders, printers, pricing, totals] = await Promise.all([
    db
      .from("print_orders")
      .select(
        "id,public_id,updated_at,created_at,completed_at,delete_at,status,customer_name,customer_mobile_masked,estimated_amount,final_amount,settings,special_instructions,order_files(id,original_name,page_count,mime_type),print_jobs(status,created_at,bridge_message)",
      )
      .eq("shop_id", shop.id)
      .neq("status", "submitted")
      .order("created_at", { ascending: false })
      .limit(500),
    db
      .from("printers")
      .select("id,name,is_default,available,online,last_seen_at")
      .eq("shop_id", shop.id),
    db
      .from("pricing_rules")
      .select("*")
      .eq("shop_id", shop.id)
      .eq("service_type", "printing")
      .eq("paper_type", "standard"),
    db.rpc("store_totals", { sid: shop.id }),
  ]);
  if (orders.error || printers.error || pricing.error)
    throw Error("Store data unavailable");
  const { data: summary, error: bad } = totals;
  if (bad) throw bad;
  return (
    <AdminDashboard
      root={root}
      security={security}
      key={shop.id}
      shop={shop}
      role={member.role}
      initialOrders={orders.data}
      printers={printers.data}
      pricing={pricing.data}
      totals={summary}
    />
  );
}
