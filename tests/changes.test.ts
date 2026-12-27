import { expect, it } from "vitest";
import { editQuote, ready } from "@/lib/order-edit";
import { bridgePackage } from "@/lib/bridge-package";
import { unzipSync, strFromU8 } from "fflate";
const input = {
  paperSize: "A4",
  mode: "bw",
  side: "double",
  copies: 3,
  orientation: "portrait",
  pageRange: "2,1,2",
};
const files = [{ page_count: 4 }, { page_count: 2 }];
const rates = [
  {
    id: "rate",
    paper_size: "A4",
    print_mode: "bw",
    paper_side: "double",
    duplex_multiplier: 0.9,
    price_per_page: 2,
  },
] as const;
it("reprices edited jobs per file, normalizing overlaps", () => {
  expect(editQuote(input, files, [...rates])).toMatchObject({
    total_pages: 4,
    estimated_amount: 21.6,
    pricing_rule_id: "rate",
    settings: { pageRange: "1-2" },
  });
});
it("blocks edits with missing pages, unsupported rates and invalid copies", () => {
  for (const diff of [
    { copies: 0 },
    { copies: 100 },
    { pageRange: "3" },
    { mode: "color" },
  ])
    expect(() => editQuote({ ...input, ...diff }, files, [...rates])).toThrow();
  expect(() => editQuote(input, [], [...rates])).toThrow();
});
it("excludes disconnected printers and expired heartbeats", () => {
  const p = {
    online: true,
    available: true,
    last_seen_at: new Date(0).toISOString(),
  };
  expect(ready(p, 99999)).toBe(true);
  expect(ready(p, 100000)).toBe(false);
  expect(ready({ ...p, available: false }, 0)).toBe(false);
  expect(ready({ ...p, online: false }, 0)).toBe(false);
});
it("packages only the paired launcher, locked dependencies and credentials", async () => {
  const c = {
    deviceId: "mock",
    deviceToken: "local-test",
    serverUrl: "https://example.org",
    storageUrl: "https://storage.example.org",
  };
  const z = unzipSync(await bridgePackage(c));
  expect(Object.keys(z).sort()).toEqual([
    "Start-Printora.cmd",
    "config.json",
    "index.js",
    "package-lock.json",
    "package.json",
    "render.js",
  ]);
  expect(JSON.parse(strFromU8(z["config.json"]))).toEqual(c);
  expect(strFromU8(z["Start-Printora.cmd"])).toContain("node.exe");
});
