"use client";
import { Appearance, Contact } from "../brand";
import { useState, useEffect } from "react";
import { Printer, ArrowRight, CircleCheck } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { combos, live } from "@/lib/access";
import { createClient } from "@/lib/supabase/client";
type Store = {
  id: string;
  name: string;
  slug: string;
  phone: string;
  address: string;
  contact_email: string;
  owner_label: string;
  subscription: string;
  valid_until: string | null;
  requested_at: string | null;
  payment_ref: string;
  active: boolean;
};
export function Poster({ slug, name }: { slug: string; name: string }) {
  const [png, set] = useState("");
  useEffect(() => {
    QRCode.toDataURL(location.origin + "/print/" + slug, {
      width: 960,
      margin: 4,
    }).then(set);
  }, [slug]);
  return png ? (
    <div className="poster">
      <h2>{name}</h2>
      <Image
        unoptimized
        height={210}
        alt="Scan to print"
        src={png}
        width={210}
      />
      <b>Scan to upload & print</b>
      <p>
        {location.origin}/print/{slug}
      </p>
      <a className="primary" href={png} download={slug + ".png"}>
        Save QR
      </a>{" "}
      <button
        className="secondary"
        onClick={(ev) => {
          const p = ev.currentTarget.closest(".poster");
          p?.classList.add("printing");
          window.print();
          p?.classList.remove("printing");
        }}
      >
        Print poster
      </button>
    </div>
  ) : (
    <p>Preparing QR…</p>
  );
}
export default function Stores({
  root,
  security,
  platform,
  create,
  shops,
}: {
  root: boolean;
  security?: boolean;
  platform: boolean;
  create: boolean;
  shops: Store[];
}) {
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [search, setSearch] = useState("");
  async function run(data: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const out = await res.json();
      if (!res.ok) {
        setBusy(false);
        return setMsg(out.error);
      }
      if (out.id)
        location.replace("/store-owner?store=" + encodeURIComponent(out.id));
      else location.reload();
    } catch {
      setMsg("Check your connection and reload to check the result.");
      setBusy(false);
    }
  }
  return (
    <main className="shell stores pb-20">
      <header className="toolbar py-6">
        <a href="/admin" className="brand">
          <span className="brand-mark">
            <Printer />
          </span>
          Printora
        </a>
        <nav className="flex flex-wrap gap-3">
          <Appearance />
          <a className="secondary" href="/store-owner?view=stores">
            My stores
          </a>
          {security && (
            <a className="primary" href="/admin/security">
              Set up Super Admin
            </a>
          )}
          {root && (
            <a className="secondary" href="/super-admin">
              Super admin
            </a>
          )}
          <button
            onClick={async () => {
              await createClient().auth.signOut();
              location.assign(new URL("/admin/login", location.origin).href);
            }}
          >
            Sign out
          </button>
        </nav>
      </header>
      {msg && (
        <p role="alert" className="notice error sticky top-2 z-50">
          {msg}
        </p>
      )}
      {create ? (
        <form
          className="max-w-3xl mx-auto grid gap-5"
          onSubmit={(ev) => {
            ev.preventDefault();
            const f = new FormData(ev.currentTarget);
            run({
              ...Object.fromEntries(f),
              action: "create",
              prices: f.getAll("rate"),
            });
          }}
        >
          <h1>Create your store</h1>
          <section className="card card-pad form-grid">
            {[
              ["name", "Store name"],
              ["owner", "Owner name"],
              ["phone", "10-digit phone"],
              ["address", "Full address with PIN"],
              ["hours", "Opening hours"],
              ["slug", "Store URL ending"],
            ].map(([k, l]) => (
              <label className="field" key={k}>
                {l}
                <input
                  required
                  name={k}
                  className="input"
                  minLength={k === "slug" ? 3 : 2}
                  maxLength={k === "slug" ? 45 : 100}
                  pattern={
                    k === "phone"
                      ? "[0-9]{10}"
                      : k === "slug"
                        ? "[a-z0-9]+(-[a-z0-9]+)*"
                        : undefined
                  }
                  placeholder={k === "slug" ? "surat-print" : undefined}
                />
              </label>
            ))}
          </section>
          <section className="card card-pad">
            <h2>Print rates · ₹ per printed side</h2>
            <p className="muted mb-5">
              Leave unavailable options blank. Double-sided rates apply to each
              printed page.
            </p>
            {combos.map((c, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-3 py-2 border-b border-orange-100"
              >
                <b>
                  {c.paper} · {c.mode === "bw" ? "B&W" : "Color"} · {c.side}
                </b>
                <input
                  aria-label={Object.values(c).join(" ")}
                  name="rate"
                  className="input max-w-28"
                  type="number"
                  min="0.01"
                  max="99999"
                  step=".01"
                  placeholder="Off"
                />
              </div>
            ))}
          </section>
          <button disabled={busy} className="primary">
            {busy ? "Creating…" : "Create store & generate QR"} <ArrowRight />
          </button>
        </form>
      ) : (
        <>
          <div className="toolbar mb-5">
            <h1>{platform ? "Super Admin Dashboard" : "Store Owner Dashboard"}</h1>
            {!platform && <a className="primary" href="/store-owner?view=create">+ Create your store</a>}
          </div>
          {platform && <div className="platform-stats">{[["Total stores", shops.length], ["Active", shops.filter(s => live(s)).length], ["Pending", shops.filter(s => s.subscription === "pending").length], ["Suspended", shops.filter(s => s.subscription === "suspended").length]].map(([label, count]) => <div className="card card-pad" key={label}><p>{label}</p><h2>{count}</h2></div>)}</div>}
          {platform && (
            <input
              className="input mb-4"
              placeholder="Search name, phone or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          {!shops.length && (
            <p className="notice">
              No stores yet. Set up your first store to get a QR code.
            </p>
          )}
          <div className="grid md:grid-cols-2 gap-5">
            {shops
              .filter((s) =>
                [s.name, s.phone, s.contact_email]
                  .join(" ")
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((s) => (
                <section
                  className="card card-pad grid gap-3 content-start"
                  key={s.id}
                >
                  <div className="toolbar">
                    <h2>
                      <Printer size={20} /> {s.name}
                    </h2>
                    <span
                      className="badge"
                      data-status={live(s) ? "completed" : s.subscription}
                    >
                      {live(s)
                        ? "Active"
                        : s.subscription === "active"
                          ? "Expired"
                          : s.subscription}
                    </span>
                  </div>
                  <p>
                    {s.owner_label} · {s.phone} · {s.contact_email}
                    <br />
                    {s.address}
                  </p>
                  {s.valid_until && (
                    <p>
                      Valid until{" "}
                      {new Date(s.valid_until).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}{" "}
                      IST
                    </p>
                  )}
                  {s.requested_at && (
                    <p className="notice">
                      Approval requested ·{" "}
                      {s.payment_ref || "No reference supplied"}
                    </p>
                  )}
                  {platform ? (
                    <form
                      className="approval"
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const days = Number(
                          new FormData(ev.currentTarget).get("days"),
                        );
                        if (
                          confirm(
                            "Approve " + s.name + " for " + days + " days?",
                          )
                        )
                          run({ action: "approve", id: s.id, days });
                      }}
                    >
                      {(!live(s) || s.requested_at) && (
                        <>
                          <input
                            aria-label="Access days"
                            className="input max-w-24"
                            name="days"
                            type="number"
                            min="1"
                            max="3660"
                            defaultValue="30"
                            required
                          />{" "}
                          days
                          <button className="primary grant" disabled={busy}>
                            <CircleCheck size={18} />{" "}
                            {live(s) ? "Approve renewal" : "Approve store"}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="danger"
                        disabled={busy || s.subscription === "suspended"}
                        onClick={() => {
                          if (confirm("Block access for " + s.name + "?"))
                            run({ action: "suspend", id: s.id });
                        }}
                      >
                        Suspend
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={busy}
                        onClick={() => {
                          const accepted = confirm(
                            "PERMANENTLY DELETE “" + s.name + "”? This removes the store, its orders, bills, print files, members, and activity history. Owner login accounts will remain. This cannot be undone.",
                          );
                          if (accepted)
                            run({ action: "delete", id: s.id });
                        }}
                      >
                        Delete store permanently
                      </button>
                    </form>
                  ) : (
                    <>
                      {live(s) && (
                        <a
                          className="primary text-center"
                          href={"/store-owner?store=" + s.id}
                        >
                          Open dashboard →
                        </a>
                      )}
                      <form
                        className="flex gap-2"
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          run({
                            action: "request",
                            id: s.id,
                            ref: new FormData(ev.currentTarget).get("ref"),
                          });
                        }}
                      >
                        <input
                          className="input"
                          name="ref"
                          maxLength={100}
                          placeholder="Payment reference (optional)"
                        />
                        <button disabled={busy} className="secondary">
                          {s.requested_at
                            ? "Update request"
                            : "Request renewal"}
                        </button>
                      </form>
                      <details>
                        <summary>Store QR</summary>
                        <Poster {...s} />
                      </details>
                    </>
                  )}
                </section>
              ))}
          </div>
        </>
      )}
      <Contact />
    </main>
  );
}

export function PendingDashboard({
  name,
  slug,
}: {
  name: string;
  slug: string;
}) {
  useEffect(() => {
    const t = setInterval(() => location.reload(), 30000);
    return () => clearInterval(t);
  }, []);
  return (
    <main className="mx-auto max-w-xl p-5">
      <div className="toolbar">
        <a href="/store-owner?view=stores">← My stores</a>
        <button className="secondary" onClick={() => location.reload()}>
          Refresh
        </button>
      </div>
      <Appearance />
      <h1>{name}</h1>
      <p className="notice">
        Dashboard · Approval pending. Orders and printing open automatically
        after approval.
      </p>
      <div className="card card-pad text-center">
        <Poster name={name} slug={slug} />
      </div>
      <Contact />
    </main>
  );
}
