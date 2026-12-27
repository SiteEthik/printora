import { NextResponse } from "next/server";
import { authenticateBridge } from "@/lib/bridge-auth";

export async function POST(request: Request) {
  try {
    const { admin, device } = await authenticateBridge(request);
    const { printers, version } = await request.json();
    if (!Array.isArray(printers) || printers.length > 50)
      throw new Error("Invalid printer list");
    for (const p of printers) {
      if (typeof p.name !== "string" || p.name.length > 200) continue;
      const { error } = await admin
        .from("printers")
        .upsert(
          {
            shop_id: device.shop_id,
            device_id: device.id,
            system_name: p.name,
            name: p.name,
            online: p.offline === false,
            capabilities: { paperSizes: p.paperSizes || [] },
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: "shop_id,device_id,system_name" },
        );
      if (error) throw error;
    }
    await admin
      .from("printer_devices")
      .update({
        bridge_version: String(version || "unknown"),
        connection_status: "online",
        last_seen_at: new Date().toISOString(),
      })
      .eq("id", device.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error && e.message === "UNAUTHORIZED"
            ? "Invalid device credentials"
            : "Sync failed",
      },
      {
        status: e instanceof Error && e.message === "UNAUTHORIZED" ? 401 : 400,
      },
    );
  }
}
