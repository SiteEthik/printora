import { useEffect, useRef, useState } from "react";
import type { AdminOrder, PricingRule } from "@/lib/types";
import { editQuote } from "@/lib/order-edit";
export default function Editor({
  order,
  rules,
  close,
  saved,
}: {
  order: AdminOrder;
  rules: PricingRule[];
  close: () => void;
  saved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [s, set] = useState(order.settings),
    [note, setNote] = useState(order.special_instructions ?? ""),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  let quote: ReturnType<typeof editQuote> | undefined,
    problem = "";
  try {
    quote = editQuote(s, order.order_files, rules);
  } catch (e) {
    problem = (e as Error).message;
  }
  return (
    <dialog
      aria-label="Edit print order"
      className="card card-pad m-auto w-[min(94vw,480px)] backdrop:bg-black/45"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!quote || busy) return;
          wait(true);
          try {
            const res = await fetch("/api/admin/orders/" + order.id, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                settings: s,
                instructions: note,
                version: order.updated_at,
                estimate: quote.estimated_amount,
              }),
            });
            if (!res.ok) return warn((await res.json()).error);
            saved();
          } catch {
            warn("Check your connection and refresh before trying again.");
          } finally {
            wait(false);
          }
        }}
      >
        <h2>Edit {order.public_id}</h2>
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["paperSize", "Paper", ["A4", "A3", "A5", "Legal", "Letter"]],
              ["mode", "Mode", ["bw", "color"]],
              ["side", "Sides", ["single", "double"]],
              ["orientation", "Orientation", ["portrait", "landscape"]],
            ] as const
          ).map(([k, label, values]) => (
            <label key={k} className="field">
              {label}
              <select
                className="input"
                value={s[k]}
                onChange={(e) => set({ ...s, [k]: e.target.value })}
              >
                {values.map((v) => (
                  <option value={v} key={v}>
                    {v === "bw" ? "B&W" : v[0].toUpperCase() + v.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="field">
            Copies
            <input
              className="input"
              required
              type="number"
              min={1}
              max={99}
              value={s.copies || ""}
              onChange={(e) => set({ ...s, copies: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            Pages per file
            <input
              className="input"
              maxLength={100}
              placeholder="all or 1-3,5"
              value={s.pageRange}
              onChange={(e) => set({ ...s, pageRange: e.target.value })}
            />
          </label>
        </div>
        <label className="field">
          Instructions
          <textarea
            className="input"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <strong aria-live="polite">
          {quote ? "Estimate ₹" + quote.estimated_amount.toFixed(2) : problem}
        </strong>
        {error && <p role="alert">{error}</p>}
        <div className="flex gap-3 justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={close}
            className="secondary"
          >
            Close
          </button>
          <button disabled={!quote || busy} className="primary">
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
