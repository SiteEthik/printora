export function live(
  s: {
    active: boolean;
    subscription: string;
    valid_until: string | null;
  } | null,
  now = Date.now(),
) {
  return (
    !!s &&
    s.active &&
    s.subscription === "active" &&
    (!s.valid_until || Date.parse(s.valid_until) > now)
  );
}
export function day(iso: string) {
  return new Date(Date.parse(iso) + 19800000).toISOString().slice(0, 10);
}
export const papers = ["A4", "A3", "A5", "Legal", "Letter"];
export const combos = papers.flatMap((paper) =>
  ["bw", "color"].flatMap((mode) =>
    ["single", "double"].map((side) => ({ paper, mode, side })),
  ),
);
