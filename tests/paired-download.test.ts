import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { bridgePackage } from "@/lib/bridge-package";
import { loadRuntime, pairedZip } from "@/lib/connector-download";
import { printSettingsSchema } from "@/lib/validation";
it("isolates private configurations across two downloads and includes bundled Windows binaries", async () => {
  vi.stubGlobal(
    "fetch",
    async (path: string) =>
      new Response(new Uint8Array(readFileSync("public" + path))),
  );
  try {
    const runtime = await loadRuntime(() => {});
    for (const deviceId of ["store-a", "store-b"]) {
      const config = {
        deviceId,
        deviceToken: deviceId + "-secret",
        serverUrl: "https://example.org",
        storageUrl: "https://storage.example.org",
      };
      const personal = await bridgePackage(config);
      const bytes = new Uint8Array(
        await pairedZip(runtime, personal.buffer).arrayBuffer(),
      );
      const files = unzipSync(bytes, {
        filter: (e) =>
          !e.name.startsWith("node_modules/") || e.name.endsWith("msvc.node"),
      });
      expect(
        Object.keys(files).filter((s) => s.endsWith("config.json")),
      ).toEqual(["config.json"]);
      expect(JSON.parse(strFromU8(files["config.json"]))).toEqual(config);
      expect(files["bridge.log"]).toBeUndefined();
      expect(unzipSync(bytes, { filter: e => e.name === "node_modules/@hyzyla/pdfium/dist/pdfium.wasm" })["node_modules/@hyzyla/pdfium/dist/pdfium.wasm"].length).toBeGreaterThan(1000000);
      expect(strFromU8(files["node.exe"].slice(0, 2))).toBe("MZ");
      expect(Object.keys(files).some((s) => s.endsWith("msvc.node"))).toBe(
        true,
      );
      expect(strFromU8(files["Start-Printora.cmd"])).toContain("node.exe");
    }
  } finally {
    vi.unstubAllGlobals();
  }
}, 30000);
it("blocks corrupted static files", async () => {
  vi.stubGlobal("fetch", async () => new Response("damaged"));
  try {
    await expect(loadRuntime(() => {})).rejects.toThrow("Incomplete");
  } finally {
    vi.unstubAllGlobals();
  }
});
it("accepts 1–99 whole copies", () => {
  const settings = {
    paperSize: "A4",
    mode: "bw",
    side: "single",
    orientation: "portrait",
  };
  for (const copies of [1, 3, 99, 0, 100, 1.5])
    expect(printSettingsSchema.safeParse({ ...settings, copies }).success).toBe(
      [1, 3, 99].includes(copies),
    );
});
