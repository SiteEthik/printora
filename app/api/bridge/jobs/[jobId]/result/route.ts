import { NextResponse } from "next/server";
import { authenticateBridge } from "@/lib/bridge-auth";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  try {
    const { jobId } = await params;
    const { admin, device } = await authenticateBridge(request);
    const body = await request.json();
    if (!["downloading", "spooling", "spooled", "failed"].includes(body.status))
      throw new Error("Invalid status");
    const { data: job } = await admin
      .from("print_jobs")
      .select("id,order_id,shop_id,status")
      .eq("id", jobId)
      .eq("shop_id", device.shop_id)
      .eq("device_id", device.id)
      .single();
    if (!job) throw new Error("Job not found");
    if (["spooled", "failed"].includes(job.status))
      return NextResponse.json(
        { ok: job.status === body.status },
        { status: job.status === body.status ? 200 : 409 },
      );
    const patch: Record<string, unknown> = {
      status: body.status,
      updated_at: new Date().toISOString(),
      bridge_message: String(body.message || "").slice(0, 1000),
    };
    if (body.status === "spooled") patch.spooled_at = new Date().toISOString();
    if (body.status === "failed") {
      patch.failed_at = new Date().toISOString();
      patch.error_code = String(body.errorCode || "PRINT_FAILED").slice(0, 80);
    }
    const { error } = await admin
      .from("print_jobs")
      .update(patch)
      .eq("id", jobId);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not update job" },
      {
        status: e instanceof Error && e.message === "UNAUTHORIZED" ? 401 : 400,
      },
    );
  }
}
