"use client";
import { Appearance } from "../../brand";

import { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  FileText,
  Loader2,
  Printer,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { calculateEstimate } from "@/lib/pricing";
import type { OrderFileInput, PricingRule, PrintSettings } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";

type Shop = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  opening_hours?: { text?: string };
  theme: Record<string, string> | null;
};
type LocalFile = OrderFileInput & { file: File; key: string };

const initial: PrintSettings = {
  paperSize: "A4",
  mode: "bw",
  side: "single",
  copies: 1,
  orientation: "portrait",
  pageRange: "all",
  scaling: "fit",
};

export default function CustomerPortal({
  shop,
  pricing,
}: {
  shop: Shop;
  pricing: PricingRule[];
}) {
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [settings, setSettings] = useState<PrintSettings>(() => {
    const r =
      pricing.find(
        (r) =>
          r.paper_size === "A4" &&
          r.print_mode === "bw" &&
          r.paper_side === "single",
      ) || pricing[0];
    return r
      ? {
          ...initial,
          paperSize: r.paper_size as PrintSettings["paperSize"],
          mode: r.print_mode,
          side: r.paper_side,
        }
      : initial;
  });
  const available = pricing.filter((r) => r.active !== false);
  const modes = available.filter((r) => r.paper_size === settings.paperSize);
  const sides = modes.filter((r) => r.print_mode === settings.mode);
  function selectOption(
    paper: PrintSettings["paperSize"],
    mode: PrintSettings["mode"],
  ) {
    const choices = available.filter((r) => r.paper_size === paper);
    const selected =
      choices.find(
        (r) => r.print_mode === mode && r.paper_side === settings.side,
      ) ??
      choices.find((r) => r.print_mode === mode) ??
      choices[0];
    if (selected)
      setSettings({
        ...settings,
        paperSize: paper,
        mode: selected.print_mode,
        side: selected.paper_side,
      });
  }
  const changeCopies = (copies: number) => {
    if (!busy && Number.isInteger(copies) && copies >= 1 && copies <= 99)
      setSettings((old) => ({ ...old, copies }));
  };
  const [drag, setDrag] = useState(false);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    orderId: string;
    accessCode: string;
  } | null>(null);
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const estimate = useMemo(() => {
    try {
      return calculateEstimate(files, settings, pricing);
    } catch {
      return null;
    }
  }, [files, settings, pricing]);
  async function addFiles(list: FileList | File[]) {
    if (reading || busy) return;
    const items = Array.from(list);
    if (fileInput.current) fileInput.current.value = "";
    if (
      items.length + files.length > 10 ||
      items.some((f) => f.size > 100 * 1024 * 1024) ||
      [...items, ...files].reduce((n, f) => n + f.size, 0) > 100 * 1024 * 1024
    )
      return setError("Upload up to 10 files, with a maximum combined size of 100 MB. Each file must be 100 MB or smaller.");
    setReading(true);
    setError("");
    const next: LocalFile[] = [];
    for (const file of items) {
      if (!file.size) {
        setError("Empty files cannot be printed.");
        continue;
      }
      if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
        setError(`${file.name} is not a supported PDF/JPG/PNG file.`);
        continue;
      }
      try {
        let pageCount = 1;
        if (file.type === "application/pdf")
          pageCount = (
            await PDFDocument.load(await file.arrayBuffer(), {
              ignoreEncryption: false,
            })
          ).getPageCount();
        if (pageCount < 1 || pageCount > 2000) throw Error();
        next.push({
          file,
          key: crypto.randomUUID(),
          name: file.name,
          size: file.size,
          type: file.type,
          pageCount,
        });
      } catch {
        setError(`${file.name} is corrupted or password-protected.`);
      }
    }
    setFiles((old) => [...old, ...next].slice(0, 10));
    // Every newly selected upload starts with the safe fit setting, even if
    // the customer used Actual size for a previous file/job.
    if (next.length) setSettings((old) => ({ ...old, scaling: "fit" }));
    setReading(false);
  }
  async function submit() {
    if (mobile && !/^[6-9]\d{9}$/.test(mobile))
      return setError("Enter a valid Indian mobile number or leave it blank.");
    if (!files.length) return setError("Upload at least one document.");
    if (!estimate)
      return setError("No price is configured for these print options.");
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const uploaded: Array<{ path: string; name: string; type: string; size: number }> = [];
      for (const item of files) {
        const signResponse = await fetch("/api/public/uploads/sign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ shopSlug: shop.slug, name: item.file.name, type: item.file.type, size: item.file.size }),
        });
        const signData = await signResponse.json().catch(() => ({}));
        if (!signResponse.ok || !signData.path || !signData.token)
          throw new Error(signData.error || `Could not prepare upload for ${item.file.name}.`);
        const { error: uploadError } = await supabase.storage
          .from("print-documents")
          .uploadToSignedUrl(signData.path, signData.token, item.file, {
            contentType: item.file.type,
            cacheControl: "0",
          });
        if (uploadError) throw new Error(`${item.file.name}: ${uploadError.message}`);
        uploaded.push({ path: signData.path, name: item.file.name, type: item.file.type, size: item.file.size });
      }
      const response = await fetch("/api/public/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key":
            sessionStorage.getItem("print-idempotency-" + shop.id) ||
            (() => {
              const id = crypto.randomUUID();
              sessionStorage.setItem("print-idempotency-" + shop.id, id);
              return id;
            })(),
        },
        body: JSON.stringify({
          shopSlug: shop.slug,
          amount: estimate.amount,
          settings,
          customer: { name, mobile, instructions },
          files: uploaded,
        }),
      });
      const data = await response.json().catch(() => ({
        error: `Server returned an unexpected response (HTTP ${response.status}). Please retry.`
      }));
      if (response.status === 409)
        sessionStorage.removeItem("print-idempotency-" + shop.id);
      if (!response.ok)
        throw new Error(data.error || "Could not submit the order.");
      sessionStorage.removeItem("print-idempotency-" + shop.id);
      setResult(data);
      setFiles([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit the order.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="portal">
      <header className="topbar">
        <div className="shell topbar-inner">
          <div className="brand">
            <span className="brand-mark">
              <Printer size={21} />
            </span>
            {shop.name}
          </div>
          <Appearance />
          <span className="pill" style={{ margin: 0 }}>
            <ShieldCheck size={14} />
            Secure upload
          </span>
        </div>
      </header>
      <section className="hero shell">
        <h1>New print order</h1>

        <p>
          {[shop.address, shop.phone, shop.opening_hours?.text]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </section>
      <div className="shell grid-main">
        <div style={{ display: "grid", gap: 18 }}>
          <section className="card card-pad">
            <h2 className="section-title">
              <span className="step">1</span>Upload documents
            </h2>
            <div
              className={`dropzone ${drag ? "drag" : ""}`}
              tabIndex={0}
              role="button"
              onKeyDown={(ev) => {
                if (["Enter", " "].includes(ev.key)) {
                  ev.preventDefault();
                  fileInput.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                addFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInput.current?.click()}
            >
              <span className="upload-icon">
                <UploadCloud size={30} />
              </span>
              <h3>
                {reading ? "Reading pages…" : "Choose files or drop them here"}
              </h3>
              <p className="muted">
                PDF, JPG or PNG · up to 100 MB total · up to 10 files
                <br />
                For Word and Excel, export to PDF first.
              </p>
              <input
                ref={fileInput}
                hidden
                type="file"
                multiple
                accept="application/pdf,image/jpeg,image/png"
                onChange={(e) => e.target.files && addFiles(e.target.files)}
              />
            </div>
            {error && (
              <p role="alert" className="notice error">
                {error}
              </p>
            )}
            {files.map((f) => (
              <div className="file-row" key={f.key}>
                <FileText color="#ef6c24" />
                <div>
                  <strong>{f.name}</strong>
                  <small>
                    {f.pageCount} page{f.pageCount === 1 ? "" : "s"} ·{" "}
                    {(f.size / 1048576).toFixed(2)} MB{" "}
                    {estimate && (
                      <>
                        · ₹
                        {calculateEstimate(
                          [f],
                          settings,
                          pricing,
                        ).amount.toFixed(2)}
                      </>
                    )}
                  </small>
                  <button
                    style={{ color: "#a64010" }}
                    onClick={() => {
                      const url = URL.createObjectURL(f.file);
                      window.open(url, "_blank", "noopener,noreferrer");
                      setTimeout(() => URL.revokeObjectURL(url), 60000);
                    }}
                  >
                    Preview
                  </button>
                </div>
                <button
                  className="secondary"
                  aria-label="Remove file"
                  onClick={() =>
                    setFiles((old) => old.filter((x) => x.key !== f.key))
                  }
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </section>
          <section className="card card-pad">
            <h2 className="section-title">
              <span className="step">2</span>Print settings
            </h2>
            <div className="copy-row">
              <div>
                <label htmlFor="print-copies">How many copies?</label>
                <small>For each document · 1–99</small>
              </div>
              <div className="copy-stepper">
                <button
                  type="button"
                  disabled={busy || settings.copies <= 1}
                  aria-label="Decrease copies"
                  onClick={() => changeCopies(settings.copies - 1)}
                >
                  −
                </button>
                <select
                  id="print-copies"
                  disabled={busy}
                  value={settings.copies}
                  onChange={(e) => changeCopies(Number(e.target.value))}
                >
                  {Array.from({ length: 99 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || settings.copies >= 99}
                  aria-label="Increase copies"
                  onClick={() => changeCopies(settings.copies + 1)}
                >
                  +
                </button>
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Paper size</label>
                <select
                  className="input"
                  value={settings.paperSize}
                  onChange={(e) =>
                    selectOption(
                      e.target.value as PrintSettings["paperSize"],
                      settings.mode,
                    )
                  }
                >
                  {Array.from(new Set(available.map((r) => r.paper_size))).map(
                    (size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <div className="field">
                <label>Print mode</label>
                <div className="segmented">
                  <button
                    className={settings.mode === "bw" ? "active" : ""}
                    disabled={!modes.some((r) => r.print_mode === "bw")}
                    onClick={() => selectOption(settings.paperSize, "bw")}
                  >
                    B&amp;W
                  </button>
                  <button
                    className={settings.mode === "color" ? "active" : ""}
                    disabled={!modes.some((r) => r.print_mode === "color")}
                    onClick={() => selectOption(settings.paperSize, "color")}
                  >
                    Color
                  </button>
                </div>
              </div>
              <div className="field">
                <label>Paper side</label>
                <div className="segmented">
                  <button
                    disabled={!sides.some((r) => r.paper_side === "single")}
                    className={settings.side === "single" ? "active" : ""}
                    onClick={() => setSettings({ ...settings, side: "single" })}
                  >
                    Single
                  </button>
                  <button
                    disabled={!sides.some((r) => r.paper_side === "double")}
                    className={settings.side === "double" ? "active" : ""}
                    onClick={() => setSettings({ ...settings, side: "double" })}
                  >
                    Double
                  </button>
                </div>
              </div>
              <div className="field">
                <label>Orientation</label>
                <select
                  className="input"
                  value={settings.orientation}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      orientation: e.target.value as "portrait" | "landscape",
                    })
                  }
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
              <div className="field">
                <label>Scaling</label>
                <select
                  className="input"
                  value={settings.scaling}
                  onChange={(e) => setSettings({ ...settings, scaling: e.target.value as "fit" | "actual" })}
                >
                  <option value="fit">Fit to Printable Area (recommended)</option>
                  <option value="actual">Actual size</option>
                </select>
              </div>
              <div className="field">
                <label>Page range</label>
                <input
                  className="input"
                  value={settings.pageRange}
                  onChange={(e) =>
                    setSettings({ ...settings, pageRange: e.target.value })
                  }
                  maxLength={100}
                  placeholder="all or 1-3,5"
                />
              </div>
            </div>
          </section>
          <section className="card card-pad">
            <h2 className="section-title">
              <span className="step">3</span>Your details{" "}
              <small className="muted">(optional)</small>
            </h2>
            <div className="form-grid">
              <div className="field">
                <label>Name</label>
                <input
                  className="input"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Mobile</label>
                <input
                  className="input"
                  inputMode="numeric"
                  maxLength={10}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))}
                />
              </div>
            </div>
            <div className="field" style={{ marginTop: 14 }}>
              <label>Special instructions</label>
              <textarea
                className="input"
                rows={3}
                maxLength={500}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Staple, paper type, urgent, etc."
              />
            </div>
          </section>
        </div>
        <aside
          id="summary"
          aria-live="polite"
          className="card card-pad summary"
        >
          <h2>
            <FileText size={20} /> Order summary
          </h2>
          <div className="summary-row">
            <span>Documents</span>
            <b>{files.length}</b>
          </div>
          <div className="summary-row">
            <span>Pages per set</span>
            <b>{estimate?.selectedPages ?? "—"}</b>
          </div>
          <div className="summary-row">
            <span>Settings</span>
            <b>
              {settings.paperSize} · {settings.mode.toUpperCase()}
            </b>
          </div>
          <div className="summary-row">
            <span>Copies per document</span>
            <b>{settings.copies}</b>
          </div>
          <div className="summary-row">
            <span>Rate per page</span>
            <b>
              ₹
              {Number(
                sides.find((r) => r.paper_side === settings.side)
                  ?.price_per_page || 0,
              ).toFixed(2)}
            </b>
          </div>
          <div className="price">
            <span>Estimated price</span>
            <b>{estimate ? `₹${estimate.amount.toFixed(2)}` : "₹ —"}</b>
          </div>
          <p className="muted" style={{ fontSize: 12 }}>
            {!estimate && files.length > 0 && (
              <strong>
                Check the page range for every file or select another available
                rate.{" "}
              </strong>
            )}
            Final amount may change only if the admin adjusts invalid settings
            or adds an approved service.
          </p>
          {error && <p className="notice error">{error}</p>}
          <button
            className="primary"
            style={{ width: "100%", marginTop: 12 }}
            disabled={busy || reading || !files.length || !estimate}
            onClick={submit}
          >
            {busy ? (
              <>
                <Loader2 size={17} className="animate-spin" /> Submitting…
              </>
            ) : (
              "Submit print order"
            )}
          </button>
        </aside>
      </div>
      {!result && (
        <a className="mobile-total" href="#summary">
          <span>
            {settings.copies} {settings.copies === 1 ? "copy" : "copies"} ·
            Estimate
          </span>
          <b>
            {estimate ? `₹${estimate.amount.toFixed(2)}` : "Check options"} ·
            Review ↑
          </b>
        </a>
      )}
      {result && (
        <div className="modal">
          <div className="card card-pad" style={{ textAlign: "center" }}>
            <CheckCircle2 size={55} color="#15915a" />
            <h2>Order submitted</h2>
            <p>Show this ID at the counter.</p>
            <h1 style={{ color: "#d75311", letterSpacing: ".06em" }}>
              {result.orderId}
            </h1>
            <div className="notice success">
              Tracking code: <b>{result.accessCode}</b>
              <br />
              Save both. The code protects your order status.
            </div>
            <a
              className="primary"
              style={{
                display: "inline-block",
                marginTop: 18,
                textDecoration: "none",
              }}
              href={`/track?order=${result.orderId}`}
            >
              Track order
            </a>
          </div>
        </div>
      )}
    </main>
  );
}
