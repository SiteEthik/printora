import { it, expect, vi, beforeEach } from "vitest";
import { POST as setup } from "@/app/api/admin/security/route";
import { POST as store } from "@/app/api/store/route";
const s = vi.hoisted(() => ({
  root: false,
  setup: true,
  check: vi.fn(),
  change: vi.fn(),
  rpc: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({
  identity: async () => ({
    setup: s.setup,
    root: s.root,
    user: { id: "owner", email: "owner@example.test" },
    supabase: { auth: { signOut: s.logout, updateUser: s.change } },
    db: { rpc: s.rpc },
  }),
  authError: () => ({ status: 403, message: "Forbidden" }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { signInWithPassword: s.check, signOut: vi.fn() },
  }),
}));
const request = (body: unknown) =>
  new Request("https://print.example.test/api/admin/security", {
    method: "POST",
    headers: {
      Origin: "https://print.example.test",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
const creds = () =>
  request({ current: crypto.randomUUID(), password: crypto.randomUUID() });
const approve = () =>
  store(request({ action: "approve", id: crypto.randomUUID(), days: 30 }));
beforeEach(() => {
  vi.clearAllMocks();
  s.root = false;
  s.setup = true;
  s.check.mockResolvedValue({ data: { user: { id: "owner" } } });
  s.change.mockResolvedValue({ error: null });
  s.rpc.mockResolvedValue({ data: true });
});
it("denies non-nominated users", async () => {
  s.setup = false;
  expect((await setup(creds())).status).toBe(403);
  expect(s.check).not.toHaveBeenCalled();
});
it("does not activate on invalid current password", async () => {
  s.check.mockResolvedValue({ error: true });
  expect((await setup(creds())).status).toBe(400);
  expect(s.change).not.toHaveBeenCalled();
  expect(s.rpc).not.toHaveBeenCalled();
});
it("does not activate on password change failure", async () => {
  s.change.mockResolvedValue({ error: true });
  expect((await setup(creds())).status).toBe(400);
  expect(s.rpc).not.toHaveBeenCalled();
});
it("activates only after update and signs out", async () => {
  expect((await setup(creds())).status).toBe(200);
  expect(s.change).toHaveBeenCalledBefore(s.rpc);
  expect(s.rpc).toHaveBeenCalledWith("activate_platform_admin", {
    actor: "owner",
  });
  expect(s.logout).toHaveBeenCalled();
});
it("blocks pending admins from approving", async () => {
  expect((await approve()).status).toBe(403);
  expect(s.rpc).not.toHaveBeenCalled();
});
it("approves for an activated owner", async () => {
  s.root = true;
  s.setup = false;
  expect((await approve()).status).toBe(200);
  expect(s.rpc).toHaveBeenCalledWith(
    "store_plan",
    expect.objectContaining({ actor: "owner", days: 30, decision: "approve" }),
  );
});
