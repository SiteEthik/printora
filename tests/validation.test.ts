import { describe, expect, it } from "vitest";
import {
  hasAllowedMagic,
  printSettingsSchema,
  safeFileName,
} from "@/lib/validation";

describe("file safety", () => {
  it("detects PDF signatures", () =>
    expect(
      hasAllowedMagic(
        new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
        "application/pdf",
      ),
    ).toBe(true));
  it("rejects executable bytes disguised as PDF", () =>
    expect(
      hasAllowedMagic(new Uint8Array([0x4d, 0x5a, 0, 0, 0]), "application/pdf"),
    ).toBe(false));
  it("normalizes storage names", () =>
    expect(safeFileName("../../bill final.pdf")).not.toContain("/"));
});

describe("print settings", () => {
  it("rejects excessive copies", () =>
    expect(() =>
      printSettingsSchema.parse({
        paperSize: "A4",
        mode: "bw",
        side: "single",
        copies: 100,
        orientation: "portrait",
        pageRange: "all",
      }),
    ).toThrow());
});
