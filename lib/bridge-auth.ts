import { live } from "@/lib/access";
import { createHash } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export async function authenticateBridge(request: Request) {
  const auth = request.headers.get("authorization") || "";
  const deviceId = request.headers.get("x-device-id") || "";
  if (!auth.startsWith("Bearer ") || !deviceId) throw new Error("UNAUTHORIZED");
  const tokenHash = createHash("sha256").update(auth.slice(7)).digest("hex");
  const admin = createAdminClient();
  const { data: device } = await admin
    .from("printer_devices")
    .select("id,device_id,shop_id,active,token_hash")
    .eq("device_id", deviceId)
    .eq("token_hash", tokenHash)
    .eq("active", true)
    .single();
  if (!device) throw new Error("UNAUTHORIZED");
  const { data: shop } = await admin
    .from("shops")
    .select("*")
    .eq("id", device.shop_id)
    .single();
  if (!live(shop)) throw Error("UNAUTHORIZED");
  await admin
    .from("printer_devices")
    .update({
      last_seen_at: new Date().toISOString(),
      connection_status: "online",
    })
    .eq("id", device.id);
  return { admin, device };
}
