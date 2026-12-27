import { calculateEstimate, printerRange } from "./pricing";
import { printSettingsSchema } from "./validation";
import type { PricingRule } from "./types";
export function editQuote(
  input: unknown,
  files: { page_count: number }[],
  rules: PricingRule[],
) {
  const parsed = printSettingsSchema.safeParse(input);
  if (!parsed.success)
    throw Error(
      "Check print settings. Choose 1–99 copies and a valid page range.",
    );
  if (
    !files.length ||
    files.some((f) => !Number.isInteger(f.page_count) || f.page_count < 1)
  )
    throw Error("Documents have expired or are unavailable.");
  const settings = parsed.data;
  const quote = calculateEstimate(
    files.map((f) => ({
      name: "",
      size: 0,
      type: "",
      pageCount: f.page_count,
    })),
    settings,
    rules,
  );
  settings.pageRange = printerRange(settings.pageRange, files[0].page_count);
  return {
    settings,
    estimated_amount: quote.amount,
    pricing_rule_id: quote.ruleId,
    total_pages: quote.selectedPages,
  };
}
export function ready(
  p: { available: boolean; online: boolean; last_seen_at: string | null },
  now = Date.now(),
) {
  return Boolean(
    p.available &&
    p.online &&
    p.last_seen_at &&
    Date.parse(p.last_seen_at) > now - 100000,
  );
}
