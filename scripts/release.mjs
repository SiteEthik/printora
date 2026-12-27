// Record the production build and verify the API contract without exposing any customer data.
import { createClient } from "@supabase/supabase-js";
const env = process.env;
if (env.VERCEL_ENV === "production") {
  const api = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SECRET_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (url, init) =>
          fetch(url, { ...init, signal: AbortSignal.timeout(10000) }),
      },
    },
  );
  const { data: shop, error } = await api
    .from("shops")
    .select("id")
    .eq("slug", "printora")
    .maybeSingle();
  if (error)
    throw new Error(
      "Store API check failed. Verify production environment and migrations.",
    );
  if (shop) {
    const checks = await Promise.all([
      api.rpc("store_totals", { sid: shop.id }),
      api
        .from("print_orders")
        .select("id,order_files(id),print_jobs(status)")
        .eq("shop_id", shop.id)
        .limit(1),
      api
        .from("pricing_rules")
        .select("price_per_page")
        .eq("shop_id", shop.id)
        .limit(1),
    ]);
    if (checks.some((r) => r.error))
      throw new Error("Dashboard API check failed. Check migration versions.");
    const audit = await api
      .from("audit_logs")
      .insert({
        shop_id: shop.id,
        action: "release.built",
        entity_type: "deployment",
        entity_id: env.VERCEL_GIT_COMMIT_SHA,
        metadata: {
          production: env.VERCEL_PROJECT_PRODUCTION_URL,
          deployment: env.VERCEL_URL,
        },
      });
    if (audit.error) console.warn("Could not record production build.");
  }
}
