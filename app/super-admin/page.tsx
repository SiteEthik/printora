import { redirect } from "next/navigation";
import { identity } from "@/lib/admin-auth";
import Stores from "../admin/stores";
export const dynamic = "force-dynamic";
export default async function SuperAdminPage() {
  const auth = await identity().catch((error) => {
    if (error instanceof Error && error.message === "UNAUTHORIZED") return null;
    throw error;
  });
  if (!auth) redirect("/admin/login?portal=platform");
  if (auth.platformRoleUnavailable) return <main className="shell pt-12"><p role="alert" className="notice">Platform access verification unavailable. Please retry or contact the administrator.</p><a href="/store-owner">Store Owner Dashboard</a></main>;
  if (auth.setup || auth.refresh) redirect("/admin/security");
  if (!auth.root) return <main className="shell pt-12"><h1>Access denied</h1><p className="notice">This dashboard is restricted to activated Super Admin accounts.</p><a className="secondary" href="/store-owner">Store Owner Dashboard</a></main>;
  const { data, error } = await auth.db.from("shops").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return <Stores root platform create={false} shops={data ?? []} />;
}
