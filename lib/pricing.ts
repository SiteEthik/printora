import type { OrderFileInput, PricingRule, PrintSettings } from "./types";

export function parsePageRange(range: string, totalPages: number): number[] {
  if (totalPages < 1) return [];
  const value = range.trim().toLowerCase();
  if (!value || value === "all")
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (const token of value.split(",")) {
    const part = token.trim();
    if (!part) continue;
    if (/^\d+$/.test(part)) {
      const page = Number(part);
      if (page < 1 || page > totalPages)
        throw new Error(`Page ${page} is outside this document`);
      pages.add(page);
      continue;
    }
    const match = part.match(/^(\d+)-(\d+)$/);
    if (!match) throw new Error(`Invalid page range: ${part}`);
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (start < 1 || end > totalPages || start > end)
      throw new Error(`Invalid page range: ${part}`);
    for (let page = start; page <= end; page += 1) pages.add(page);
  }
  if (!pages.size) throw new Error("Select at least one page");
  return [...pages].sort((a, b) => a - b);
}

export function calculateEstimate(
  files: OrderFileInput[],
  settings: PrintSettings,
  rules: PricingRule[],
) {
  const rule = rules.find(
    (item) =>
      item.active !== false &&
      item.paper_size === settings.paperSize &&
      item.print_mode === settings.mode &&
      item.paper_side === settings.side,
  );
  if (!rule) throw new Error("No active pricing rule for these options");
  const selectedPages = files.reduce(
    (sum, file) =>
      sum + parsePageRange(settings.pageRange, file.pageCount).length,
    0,
  );
  const multiplier =
    settings.side === "double" ? Number(rule.duplex_multiplier || 1) : 1;
  const amount =
    selectedPages * settings.copies * Number(rule.price_per_page) * multiplier;
  return {
    selectedPages,
    amount: Math.round((amount + Number.EPSILON) * 100) / 100,
    ruleId: rule.id ?? null,
  };
}
export function printerRange(range: string, total: number) {
  if (!range.trim() || range.trim().toLowerCase() === "all") return "all";
  const pages = parsePageRange(range, total);
  const groups: string[] = [];
  for (let i = 0; i < pages.length; i++) {
    const first = pages[i];
    while (pages[i + 1] === pages[i] + 1) i++;
    groups.push(first === pages[i] ? String(first) : first + "-" + pages[i]);
  }
  return groups.join(",");
}
