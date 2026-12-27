export const dynamic = "force-dynamic";
export function GET() {
  const ok = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
    process.env.SUPABASE_SECRET_KEY,
  );
  return Response.json(
    { ok, version: "3.3" },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
