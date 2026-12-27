"use client";
import { Appearance } from "../brand";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Search } from "lucide-react";

export default function TrackPage() {
  return (
    <Suspense
      fallback={
        <main className="shell" style={{ padding: 40 }}>
          Loading…
        </main>
      }
    >
      <TrackForm />
    </Suspense>
  );
}
function TrackForm() {
  const params = useSearchParams();
  const [orderId, setOrderId] = useState(params.get("order") || "");
  const [accessCode, setCode] = useState("");
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function track() {
    setBusy(true);
    setError("");
    setResult(null);
    const response = await fetch("/api/public/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, accessCode }),
    });
    const data = await response.json();
    setBusy(false);
    if (!response.ok) return setError(data.error);
    setResult(data.order);
  }
  return (
    <main
      className="shell entrance"
      style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}
    >
      <div className="card card-pad" style={{ width: "min(520px,100%)" }}>
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Search size={22} />
          </span>
          Printora
        </Link>
        <Appearance />
        <h1>Track your order</h1>
        <p className="muted">
          Use the Order ID and private tracking code shown after submission.
        </p>
        <div className="field">
          <label>Order ID</label>
          <input
            className="input"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value.toUpperCase())}
            placeholder="SP-…"
          />
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label>Tracking code</label>
          <input
            className="input"
            value={accessCode}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={8}
          />
        </div>
        {error && <p className="notice error">{error}</p>}
        <button
          className="primary"
          onClick={track}
          disabled={busy}
          style={{ width: "100%", marginTop: 16 }}
        >
          {busy ? "Checking…" : "Check status"}
        </button>
        {result && (
          <div className="notice success" style={{ marginTop: 16 }}>
            <b>{String(result.public_id)}</b>
            <br />
            Status:{" "}
            <b style={{ textTransform: "capitalize" }}>
              {String(result.status)}
            </b>
            <br />
            Estimated: ₹{Number(result.estimated_amount).toFixed(2)}
            {result.final_amount != null && (
              <>
                <br />
                Final: ₹{Number(result.final_amount).toFixed(2)}
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
