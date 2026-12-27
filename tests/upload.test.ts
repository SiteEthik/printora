import { it, expect, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { printerRange } from "@/lib/pricing";
import { POST } from "@/app/api/public/orders/route";
const calls = vi.hoisted(() => ({ uploads: 0, pending: 0 }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: true }),
    storage: {
      from: () => ({
        upload: async () => {
          calls.uploads++;
          return {};
        },
      }),
    },
    from: (table: string) => ({
      data:
        table === "pricing_rules"
          ? [
              {
                paper_size: "A4",
                print_mode: "bw",
                paper_side: "single",
                price_per_page: 2,
              },
            ]
          : null,
      select() {
        return this;
      },
      eq() {
        return this;
      },
      or() {
        return this;
      },
      insert() {
        return this;
      },
      update(v: { status: string }) {
        if (v.status === "pending") calls.pending++;
        return this;
      },
      single() {
        return { data: { id: crypto.randomUUID(), portal_enabled: true } };
      },
      maybeSingle() {
        return { data: null };
      },
    }),
  }),
}));
it("compacts overlapping page selections for the Windows driver", () =>
  expect(printerRange("1-50,3,55,53-54", 100)).toBe("1-50,53-55"));
it("counts PDF pages plus photo, rejects stale totals and submits concurrent orders", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.addPage();
  const pdf = await doc.save();
  const png = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  function submit(amount: string) {
    const body = new FormData();
    body.set("shopSlug", "print-test");
    body.set("amount", amount);
    body.set(
      "settings",
      JSON.stringify({
        mode: "bw",
        side: "single",
        copies: 2,
        paperSize: "A4",
        pageRange: "all",
        orientation: "portrait",
      }),
    );
    body.append(
      "files",
      new Blob([Uint8Array.from(pdf)], { type: "application/pdf" }),
      "pair.pdf",
    );
    body.append(
      "files",
      new Blob([Uint8Array.from(png)], { type: "image/png" }),
      "photo.png",
    );
    return POST(
      new NextRequest("https://example.org/api/public/orders", {
        method: "POST",
        body,
        headers: { "idempotency-key": crypto.randomUUID() },
      }),
    );
  }
  expect((await submit("4")).status).toBe(409);
  const results = await Promise.all([submit("12"), submit("12")]);
  expect(results.map((r) => r.status)).toEqual([201, 201]);
  expect(calls).toEqual({ uploads: 4, pending: 2 });
});
