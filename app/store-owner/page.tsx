import AdminPage from "../admin/page";
export const dynamic = "force-dynamic";
export default async function StoreOwnerPage({ searchParams }: { searchParams: Promise<{ store?: string; view?: string }> }) {
  const { store, view } = await searchParams;
  return <AdminPage searchParams={Promise.resolve({ store, view: view === "create" ? "create" : view === "stores" ? "stores" : store ? undefined : "owner" })} />;
}
