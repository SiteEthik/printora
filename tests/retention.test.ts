import { it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/cron/retention/route";
const stub = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: stub }));
it("requires cron auth, checks deadline and keeps rows on a storage failure", async () => {
  vi.stubEnv("CRON_SECRET", "test-only");
  try {
    const remove = vi
      .fn()
      .mockResolvedValueOnce({ error: true })
      .mockResolvedValue({ error: null });
    const rows = {
      select: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      limit: vi
        .fn()
        .mockResolvedValue({
          data: [{ id: "file", storage_path: "private/file" }],
        }),
      delete: vi.fn().mockReturnThis(),
    };
    stub.mockReturnValue({
      from: () => rows,
      storage: { from: () => ({ remove }) },
    });
    const request = (authorization: string) =>
      new NextRequest("https://example.test/api/cron/retention", {
        headers: { authorization },
      });
    expect((await GET(request(""))).status).toBe(401);
    expect((await GET(request("Bearer test-only"))).status).toBe(500);
    expect(rows.delete).not.toHaveBeenCalled();
    expect((await GET(request("Bearer test-only"))).status).toBe(200);
    expect(rows.lte).toHaveBeenCalledWith(
      "print_orders.delete_at",
      expect.any(String),
    );
    expect(remove).toHaveBeenCalledWith(["private/file"]);
    expect(rows.delete).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllEnvs();
  }
});
