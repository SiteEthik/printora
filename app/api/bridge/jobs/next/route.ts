import { NextResponse } from "next/server";
import { authenticateBridge } from "@/lib/bridge-auth";

export async function POST(request: Request) {
  try {
    const { admin, device } = await authenticateBridge(request);
    const { data: job, error } = await admin.rpc("claim_next_print_job", {
      p_device_id: device.id,
      p_shop_id: device.shop_id,
    });
    if (error) throw error;
    const claimed = Array.isArray(job) ? job[0] : job;
    if (!claimed) return new NextResponse(null, { status: 204 });
    try {
      const { data: files } = await admin
        .from("order_files")
        .select("id,storage_path,original_name,mime_type,page_count,size_bytes")
        .eq("order_id", claimed.order_id)
        .order("created_at");
      if (!files?.length) throw Error();
      const { data: order } = await admin
        .from("print_orders")
        .select("delete_at")
        .eq("id", claimed.order_id)
        .single();
      if (!order) throw Error();
      const signed = [];
      for (const file of files ?? []) {
        const ttl = order.delete_at
          ? Math.min(
              300,
              Math.floor((Date.parse(order.delete_at) - Date.now()) / 1000),
            )
          : 300;
        if (!(ttl > 0)) throw Error();
        const { data, error: signError } = await admin.storage
          .from("print-documents")
          .createSignedUrl(file.storage_path, ttl, {
            download: file.original_name,
          });
        if (signError) throw signError;
        signed.push({
          id: file.id,
          name: file.original_name,
          mimeType: file.mime_type,
          pageCount: file.page_count,
          size: file.size_bytes,
          url: data.signedUrl,
        });
      }
      return NextResponse.json({
        job: {
          id: claimed.id,
          orderId: claimed.order_id,
          printerName: claimed.printer_name,
          settings: claimed.settings,
          files: signed,
        },
      });
    } catch (err) {
      await admin
        .from("print_jobs")
        .update({ status: "failed", error_code: "SIGN_ERROR" })
        .eq("id", claimed.id)
        .eq("status", "claimed");
      throw err;
    }
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error && e.message === "UNAUTHORIZED"
            ? "Invalid device credentials"
            : "Could not claim job",
      },
      {
        status: e instanceof Error && e.message === "UNAUTHORIZED" ? 401 : 500,
      },
    );
  }
}
