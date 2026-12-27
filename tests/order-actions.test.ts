import { it, expect, vi, beforeEach } from "vitest";
import { DELETE, PATCH } from "@/app/api/admin/orders/[orderId]/route";
const state = vi.hoisted(() => ({
  role: "owner",
  status: "cancelled",
  remove: vi.fn(),
  erase: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({
  requireShopMember: async () => ({
    membership: { role: state.role },
    user: { id: "u" },
  }),
  authError: () => ({ status: 403, message: "Forbidden" }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ remove: state.remove }) },
    from: (t: string) => ({
      data:
        t === "pricing_rules"
          ? [
              {
                paper_size: "A4",
                print_mode: "bw",
                paper_side: "single",
                price_per_page: 2,
              },
            ]
          : null,
      eq() {
        return this;
      },
      select() {
        return this;
      },
      insert() {
        return this;
      },
      delete() {
        state.erase(t);
        return this;
      },
      update(p: object) {
        state.update(p);
        return this;
      },
      maybeSingle() {
        return { data: { id: "order" } };
      },
      single() {
        return {
          data: {
            status: state.status,
            shop_id: "store",
            public_id: "SP1",
            updated_at: "v1",
            order_files: [
              { storage_path: "store/order/doc.pdf", page_count: 3 },
            ],
            print_jobs: [],
            payments_or_bills: [],
          },
        };
      },
    }),
  }),
}));
const ctx = { params: Promise.resolve({ orderId: "order" }) };
const remove = (id = "SP1") =>
  DELETE(
    new Request("https://example.org", {
      method: "DELETE",
      headers: { "X-Confirm-Order": id },
    }),
    ctx,
  );
beforeEach(() => {
  vi.clearAllMocks();
  state.role = "owner";
  state.status = "cancelled";
  state.remove.mockResolvedValue({});
});
it("deletes confirmed cancelled order and its own files", async () => {
  expect((await remove()).ok).toBe(true);
  expect(state.remove).toHaveBeenCalledWith(["store/order/doc.pdf"]);
  expect(state.erase).toHaveBeenCalledWith("print_orders");
});
it("blocks incorrect confirmation, operators and open orders before storage", async () => {
  expect((await remove("bad")).status).toBe(409);
  state.role = "operator";
  expect((await remove()).status).toBe(403);
  state.role = "admin";
  state.status = "pending";
  expect((await remove()).status).toBe(409);
  expect(state.remove).not.toHaveBeenCalled();
});
it("keeps order if storage fails", async () => {
  state.remove.mockResolvedValue({ error: true });
  expect((await remove()).ok).toBe(false);
  expect(state.erase).not.toHaveBeenCalled();
});
it("rejects stale edits and mismatched price before writing", async () => {
  state.status = "pending";
  const patch = (version: string, estimate: number) =>
    PATCH(
      new Request("https://example.org", {
        method: "PATCH",
        body: JSON.stringify({
          version,
          estimate,
          instructions: "",
          settings: {
            paperSize: "A4",
            mode: "bw",
            orientation: "portrait",
            side: "single",
            copies: 2,
            pageRange: "all",
          },
        }),
      }),
      ctx,
    );
  expect((await patch("v0", 12)).status).toBe(409);
  expect((await patch("v1", 5)).status).toBe(409);
  expect(state.update).not.toHaveBeenCalled();
  expect((await patch("v1", 12)).ok).toBe(true);
  expect(state.update).toHaveBeenCalledWith(
    expect.objectContaining({ estimated_amount: 12, total_pages: 3 }),
  );
});
