import { identity } from "@/lib/admin-auth";
import { redirect } from "next/navigation";
import Form from "./form";
export default async function Page() {
  const auth = await identity().catch(() => null);
  if (!auth) redirect("/admin/login");
  if (auth.root) redirect("/super-admin");
  if (!auth.setup && !auth.refresh) redirect("/admin");
  return <Form refresh={auth.refresh} />;
}
