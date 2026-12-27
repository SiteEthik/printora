import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import CustomerPortal from "./portal";

export const dynamic = "force-dynamic";

export default async function ShopPortal({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const payload = /^[a-z0-9-]{1,64}$/.test(slug)
    ? await getShop(slug).catch(() => null)
    : { shop: null, pricing: [] };
  if (!payload)
    return (
      <SimpleMessage
        title="Temporarily unavailable"
        text="Please try again in a minute or contact the shop."
      />
    );
  if (!payload.shop || !payload.shop.portal_enabled || !payload.pricing.length)
    return (
      <SimpleMessage
        title="Portal unavailable"
        text="This shop is not accepting online print orders right now."
      />
    );
  return <CustomerPortal shop={payload.shop} pricing={payload.pricing} />;
}

function SimpleMessage({ title, text }: { title: string; text: string }) {
  return (
    <main
      className="shell"
      style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}
    >
      <div
        className="card card-pad"
        style={{ maxWidth: 520, textAlign: "center" }}
      >
        <h1>{title}</h1>
        <p className="muted">{text}</p>
      </div>
    </main>
  );
}

const getShop = unstable_cache(
  async (slug: string) => {
    const supabase = createAdminClient();
    const { data: shop, error } = await supabase
      .from("shops")
      .select(
        "id,slug,name,logo_url,address,phone,portal_enabled,theme,opening_hours",
      )
      .eq("slug", slug)
      .eq("active", true)
      .eq("subscription", "active")
      .or("valid_until.is.null,valid_until.gt." + new Date().toISOString())
      .maybeSingle();
    if (error) throw error;
    const { data: pricing, error: pricingError } = shop
      ? await supabase
          .from("pricing_rules")
          .select(
            "id,paper_size,print_mode,paper_side,price_per_page,duplex_multiplier,active",
          )
          .eq("shop_id", shop.id)
          .eq("service_type", "printing")
          .eq("paper_type", "standard")
          .eq("active", true)
      : { data: [], error: null };
    if (pricingError) throw pricingError;
    return { shop, pricing: pricing ?? [] };
  },
  ["portal-rates-v1"],
  { revalidate: 20 },
);
