import { identity } from "@/lib/admin-auth";
import { createClient } from "@supabase/supabase-js";
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
export async function POST(req: Request) {
  if (
    req.headers.get("origin") !== new URL(req.url).origin ||
    req.headers.get("content-type") !== "application/json"
  )
    return fail("Invalid request.", 403);
  const auth = await identity().catch(() => null);
  if (!auth?.setup || !auth.user.email)
    return fail("Owner setup is unavailable.", 403);
  const { current, password } = (await req.json().catch(() => ({}))) ?? {};
  if (
    typeof password !== "string" ||
    typeof current !== "string" ||
    !current ||
    password.trim().length < 12 ||
    password.length > 128 ||
    password === current
  )
    return fail("Use a different password with at least 12 characters.");
  const check = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const validated = await check.auth.signInWithPassword({
    email: auth.user.email,
    password: current,
  });
  if (validated.error || validated.data.user?.id !== auth.user.id)
    return fail("Check your current password or wait before retrying.");
  await check.auth.signOut({ scope: "local" });
  const { error } = await auth.supabase.auth.updateUser({ password });
  if (error)
    return fail(
      "Password change failed. Try another password or sign in again.",
    );
  const activation = await auth.db.rpc("activate_platform_admin", {
    actor: auth.user.id,
  });
  await auth.supabase.auth.signOut();
  if (activation.error || !activation.data)
    return fail(
      "Password changed. Sign in again and check Super Admin setup.",
      409,
    );
  return Response.json({ ok: true });
}
