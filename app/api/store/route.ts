import { bridgePackage } from "@/lib/bridge-package";
import { identity, authError } from "@/lib/admin-auth";
import { z } from "zod";
import { combos, live } from "@/lib/access";
import { randomBytes, createHash } from "node:crypto";
const label = z.string().trim().min(2).max(100);
const setup = z.object({
  name: label,
  slug: z
    .string()
    .min(3)
    .max(45)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  owner: label,
  address: z.string().trim().min(4).max(350),
  phone: z.string().regex(/^\d{10}$/),
  hours: label,
  prices: z
    .array(
      z
        .string()
        .trim()
        .regex(/^$|^\d{1,5}(\.\d{1,2})?$/),
    )
    .length(20),
});
export async function POST(req: Request) {
  try {
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      throw Error();
    const { db, user, root } = await identity();
    const b = await req.json();
    if (b.action === "create") {
      const parsed = setup.safeParse(b);
      if (!parsed.success)
        return Response.json(
          {
            error:
              "Check address, phone, store URL and rates (max 2 decimals).",
          },
          { status: 400 },
        );
      const { prices, ...info } = parsed.data;
      const rates = combos
        .map((c, i) => ({ ...c, price: Number(prices[i]) }))
        .filter((c) => c.price > 0);
      if (!rates.length)
        return Response.json(
          { error: "Set at least one print rate." },
          { status: 400 },
        );
      const { data, error } = await db.rpc("open_store", {
        actor: user.id,
        info: { ...info, email: user.email },
        rates,
      });
      if (error)
        return Response.json(
          {
            error:
              error.code === "23505"
                ? "This store URL is taken. Choose another."
                : "Store setup failed. Check database migration and store limit.",
          },
          { status: 409 },
        );
      return Response.json({ id: data });
    }
    const sid = z.uuid().parse(b.id);
    if (b.action === "delete") {
      if (!root) throw Error("FORBIDDEN");
      const { data: files, error: filesError } = await db
        .from("order_files")
        .select("storage_path")
        .eq("shop_id", sid);
      if (filesError) throw filesError;
      const paths = (files ?? []).map((file) => file.storage_path);
      if (paths.length) {
        const { error: storageError } = await db.storage
          .from("print-documents")
          .remove(paths);
        if (storageError) throw storageError;
      }
      // Delete dependent records first. This permanently removes the store and
      // its operational history; it does not delete the owners' auth accounts.
      const deletions: [string, string][] = [
        ["print_jobs", "shop_id"],
        ["payments_or_bills", "shop_id"],
        ["order_files", "shop_id"],
        ["order_status_history", "shop_id"],
        ["print_orders", "shop_id"],
        ["printers", "shop_id"],
        ["printer_devices", "shop_id"],
        ["pricing_rules", "shop_id"],
        ["customers", "shop_id"],
        ["audit_logs", "shop_id"],
        ["shop_members", "shop_id"],
        ["shop_settings", "shop_id"],
        ["shops", "id"],
      ];
      for (const [table, column] of deletions) {
        const { error } = await db.from(table).delete().eq(column, sid);
        if (error) throw error;
      }
      return Response.json({ ok: true });
    }
    if (b.action === "pair") {
      const { data: m } = await db
        .from("shop_members")
        .select("role")
        .eq("shop_id", sid)
        .eq("user_id", user.id)
        .eq("active", true)
        .single();
      const { data: s } = await db
        .from("shops")
        .select("*")
        .eq("id", sid)
        .single();
      if (m?.role !== "owner" || !live(s)) throw Error("FORBIDDEN");
      const deviceToken = randomBytes(32).toString("hex"),
        deviceId = crypto.randomUUID();
      const serverUrl = new URL(req.url).origin;
      if (b.bundle && !serverUrl.startsWith("https://"))
        return Response.json(
          { error: "Open the dashboard over HTTPS to pair." },
          { status: 400 },
        );
      const bundle = b.bundle
        ? await bridgePackage({
            deviceId,
            deviceToken,
            storageUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
            serverUrl,
          })
        : null;
      const { error } = await db.from("printer_devices").insert({
        shop_id: sid,
        name: "Windows " + deviceId.slice(0, 6),
        device_id: deviceId,
        token_hash: createHash("sha256").update(deviceToken).digest("hex"),
      });
      if (error) throw error;
      if (bundle)
        return new Response(bundle, {
          headers: {
            "Cache-Control": "private, no-store",
            "Content-Type": "application/zip",
            "Content-Disposition":
              'attachment; filename="Printora-Connect.zip"',
          },
        });
      return Response.json(
        { deviceToken, deviceId },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const decision = z.enum(["request", "approve", "suspend"]).parse(b.action);
    if (decision !== "request" && !root) throw Error("FORBIDDEN");
    const { error } = await db.rpc("store_plan", {
      actor: user.id,
      sid,
      decision,
      days: z
        .number()
        .int()
        .min(1)
        .max(3660)
        .parse(b.days ?? 30),
      ref: z
        .string()
        .trim()
        .max(100)
        .parse(b.ref ?? ""),
    });
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (err) {
    const x = authError(err);
    return Response.json({ error: x.message }, { status: x.status });
  }
}
