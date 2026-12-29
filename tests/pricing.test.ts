import { describe, expect, it } from "vitest";
import { calculateEstimate, parsePageRange } from "@/lib/pricing";
import type { PricingRule, PrintSettings } from "@/lib/types";

const rule: PricingRule = {
  id: "r1",
  paper_size: "A4",
  print_mode: "bw",
  paper_side: "single",
  price_per_page: 2,
  duplex_multiplier: 1,
  active: true,
};
const settings: PrintSettings = {
  paperSize: "A4",
  mode: "bw",
  side: "single",
  copies: 2,
  orientation: "portrait",
  pageRange: "all",
  scaling: "fit",
};

describe("page ranges", () => {
  it("counts all pages", () =>
    expect(parsePageRange("all", 5)).toEqual([1, 2, 3, 4, 5]));
  it("deduplicates custom ranges", () =>
    expect(parsePageRange("1-3,3,5", 6)).toEqual([1, 2, 3, 5]));
  it("rejects out of bounds pages", () =>
    expect(() => parsePageRange("1-8", 7)).toThrow(/Invalid/));
});

describe("pricing", () => {
  it("uses actual pages and copies", () =>
    expect(
      calculateEstimate(
        [{ name: "x.pdf", size: 1, type: "application/pdf", pageCount: 5 }],
        settings,
        [rule],
      ),
    ).toMatchObject({ selectedPages: 5, amount: 20 }));
  it("combines multiple documents", () =>
    expect(
      calculateEstimate(
        [
          { name: "a.pdf", size: 1, type: "application/pdf", pageCount: 2 },
          { name: "b.pdf", size: 1, type: "application/pdf", pageCount: 3 },
        ],
        settings,
        [rule],
      ).amount,
    ).toBe(20));
  it("fails closed when a price is missing", () =>
    expect(() =>
      calculateEstimate(
        [{ name: "x", size: 1, type: "image/png", pageCount: 1 }],
        { ...settings, paperSize: "A3" },
        [rule],
      ),
    ).toThrow(/No active pricing/));
});
