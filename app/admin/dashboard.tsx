"use client";
import { loadRuntime, pairedZip } from "@/lib/connector-download";
import { Appearance, Contact } from "../brand";
import Editor from "./editor";
import { ready } from "@/lib/order-edit";
import { useTransition, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  BarChart3,
  Layers,
  CircleCheck,
  IndianRupee,
  Clock3,
  ChevronsUpDown,
  Inbox,
  Pencil,
  Tags,
  Download,
  FileText,
  LogOut,
  Printer,
  QrCode,
  Search,
  Store,
} from "lucide-react";
import { Poster } from "./stores";
import { day } from "@/lib/access";
import { createClient } from "@/lib/supabase/client";
import type { AdminOrder, PricingRule } from "@/lib/types";

type Shop = {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  phone: string | null;
  portal_enabled: boolean;
  retention_minutes: number;
  theme: Record<string, string> | null;
};
type PrinterRow = {
  online: boolean;
  id: string;
  name: string;
  is_default: boolean;
  available: boolean;
  last_seen_at: string | null;
  printer_devices?:
    | { connection_status: string }
    | Array<{ connection_status: string }>
    | null;
};

export default function AdminDashboard({
  shop,
  role,
  initialOrders,
  printers,
  pricing,
  totals,
  root,
  security,
}: {
  root?: boolean;
  security?: boolean;
  totals: {
    sales: number;
    month: number;
    active: number;
    today: number;
    done: number;
  };
  shop: Shop;
  role: string;
  initialOrders: AdminOrder[];
  printers: PrinterRow[];
  pricing: PricingRule[];
}) {
  const [date, setDate] = useState(""),
    [chosen, choose] = useState("");
  const router = useRouter();
  const [editor, edit] = useState<AdminOrder | null>(null),
    [refreshing, start] = useTransition(),
    [busy, wait] = useState(false);
  const online = printerRowsSafe(printers);
  function printerRowsSafe(rows: PrinterRow[]) {
    return rows.filter((p) => ready(p));
  }
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    try {
      await fn();
    } catch {
      setMessage(
        "Connection interrupted. Refresh and check the order before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  async function remove(o: AdminOrder) {
    if (
      !confirm(
        "Permanently delete " +
          o.public_id +
          " and its documents? This cannot be undone.",
      )
    )
      return;
    const res = await fetch("/api/admin/orders/" + o.id, {
      method: "DELETE",
      headers: { "X-Confirm-Order": o.public_id },
    });
    setMessage(res.ok ? "Cancelled order deleted." : (await res.json()).error);
    router.refresh();
  }
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const timer = setInterval(tick, 1000);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
    };
  }, []);
  const expired = (o: AdminOrder) =>
    !o.order_files.length ||
    !!(o.delete_at && Date.parse(o.delete_at) <= clock);
  const latest = (o: AdminOrder) =>
    o.print_jobs
      .slice()
      .sort((a, b) =>
        (b.created_at || "").localeCompare(a.created_at || ""),
      )[0];
  const working = (o: AdminOrder) =>
    o.print_jobs.some((j) =>
      ["queued", "claimed", "downloading", "spooling"].includes(j.status),
    );
  const orders = initialOrders,
    printerRows = printers;
  const [priceRules, setPriceRules] = useState(pricing);
  const [shopState, setShopState] = useState(shop);
  const [tab, setTab] = useState("orders");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const supabase = createClient();
    let queued: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (document.hidden || queued) return;
      queued = setTimeout(() => {
        queued = undefined;
        if (!document.hidden) router.refresh();
      }, 750);
    };
    document.addEventListener("visibilitychange", refresh);
    const channel = supabase
      .channel(`orders:${shop.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "print_orders",
          filter: `shop_id=eq.${shop.id}`,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "print_jobs",
          filter: "shop_id=eq." + shop.id,
        },
        refresh,
      )
      .subscribe();
    const timer = setInterval(refresh, 45000 + Math.random() * 10000);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      clearTimeout(queued);
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [shop.id, router]);
  const filtered = useMemo(
    () =>
      orders.filter(
        (o) =>
          (!date || day(o.created_at) === date) &&
          (status === "all" || o.status === status) &&
          `${o.public_id} ${o.customer_name || ""}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [orders, query, status, date],
  );
  const stats = useMemo(
    () => ({
      today: orders.filter(
        (o) =>
          new Date(o.created_at).toDateString() === new Date().toDateString(),
      ).length,
      pending: orders.filter((o) =>
        ["submitted", "pending", "processing", "printing"].includes(o.status),
      ).length,
      done: orders.filter((o) => o.status === "completed").length,
      sales: orders
        .filter((o) => o.status === "completed")
        .reduce((n, o) => n + Number(o.final_amount ?? o.estimated_amount), 0),
    }),
    [orders],
  );
  async function openFile(orderId: string, fileId: string, preview = true) {
    const response = await fetch(
      `/api/admin/files/${fileId}?order=${orderId}${preview ? "&preview=1" : ""}`,
    );
    const data = await response.json();
    if (!response.ok) return setMessage(data.error);
    window.location.assign(data.url);
  }
  async function printOrder(order: AdminOrder, reprint = false) {
    if (
      reprint &&
      !confirm(
        "Check the printer tray and Windows queue first. Reprint all selected pages × " +
          order.settings.copies +
          " without a new bill?",
      )
    )
      return;
    const available = printerRowsSafe(printers);
    const printerId = chosen
      ? available.find((p) => p.id === chosen)?.id
      : (available.find((p) => p.is_default) ?? available[0])?.id;
    if (!printerId) {
      choose("");
      setTab("printers");
      setMessage(
        "Nothing was printed. " +
          (available.length
            ? "Your previous printer went offline. Return to Orders and select another printer."
            : printers.length
              ? "Check power, paper, USB and availability. Start Printora Connect on the shop PC."
              : "Connect your Windows PC below, then return to Orders."),
      );
      router.refresh();
      return;
    }
    const response = await fetch(`/api/admin/orders/${order.id}/print`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({ printerId, reprint, settings: order.settings }),
    });
    const data = await response.json();
    setMessage(
      response.ok
        ? `${reprint ? "Reprint" : "Print"} queued for ${order.public_id}. Check the output before verifying.`
        : data.error,
    );
    if (response.ok) router.refresh();
  }
  async function updateOrder(
    order: AdminOrder,
    nextStatus: "cancelled" | "completed",
  ) {
    const reason =
      nextStatus === "cancelled"
        ? prompt("Cancellation reason:")
        : prompt(
            "Confirm physical output was checked. Optional note:",
            "Printed output verified",
          );
    if (reason === null || (nextStatus === "cancelled" && !reason.trim()))
      return;
    const response = await fetch(`/api/admin/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus, reason }),
    });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error);
    router.refresh();
    setMessage(
      nextStatus === "completed"
        ? "Order completed after physical verification."
        : "Order cancelled.",
    );
  }
  function exportCsv() {
    const rows = [
      ["Order ID", "Date", "Status", "Customer", "Estimated", "Final"],
      ...filtered.map((o) => [
        o.public_id,
        o.created_at,
        o.status,
        o.customer_name || "",
        String(o.estimated_amount),
        String(o.final_amount ?? ""),
      ]),
    ];
    const csv = rows
      .map((r) =>
        r
          .map(
            (v) =>
              `"${String(v)
                .replace(/^[=+@\\-]/, "\u0027String(v).replaceAll")
                .replaceAll('"', '""')}"`,
          )
          .join(","),
      )
      .join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${shop.slug}-orders.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function pair() {
    if (!confirm("Download a private setup ZIP for this PC? Never share it."))
      return;
    let runtime: ArrayBuffer;
    try {
      runtime = await loadRuntime(setMessage);
    } catch {
      return setMessage(
        "Windows files could not load. Check your connection and the deployed public/connect35 folder, then retry.",
      );
    }
    setMessage("Creating a private pairing for " + shop.name + "…");
    const res = await fetch("/api/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pair", id: shop.id, bundle: true }),
    });
    if (!res.ok) return setMessage((await res.json()).error);
    const a = document.createElement("a");
    const url = URL.createObjectURL(
      pairedZip(runtime, await res.arrayBuffer()),
    );
    a.href = url;
    a.download = "Printora-" + shop.slug + "-Connect.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setMessage(
      "Extract all files and open Start-Printora.cmd. Keep the ZIP and folder private.",
    );
  }
  async function logout() {
    await createClient().auth.signOut();
    router.replace("/admin/login");
    router.refresh();
  }
  async function editPrinter(p: PrinterRow) {
    const available = confirm(
      `Should ${p.name} accept jobs?\nOK = available, Cancel = disabled`,
    );
    const isDefault =
      available && confirm(`Set ${p.name} as the default printer?`);
    const response = await fetch(`/api/admin/printers/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ available, isDefault }),
    });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error);
    router.refresh();
    setMessage("Printer settings saved.");
  }
  async function addPrice() {
    const raw = prompt(
      "Enter: PAPER,MODE,SIDE,PRICE,DUPLEX_MULTIPLIER\nExample: A4,bw,single,2,1",
    );
    if (!raw) return;
    const [paper_size, print_mode, paper_side, price, duplex] = raw
      .split(",")
      .map((x) => x.trim());
    const response = await fetch("/api/admin/pricing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shopId: shop.id,
        paper_size,
        print_mode,
        paper_side,
        price_per_page: Number(price),
        duplex_multiplier: Number(duplex || 1),
        active: true,
      }),
    });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error);
    setPriceRules((old) => [...old, data.rule]);
    setMessage("Pricing rule added.");
  }
  async function editPrice(r: PricingRule) {
    const price = prompt("Price per page:", String(r.price_per_page));
    if (price === null) return;
    const response = await fetch("/api/admin/pricing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...r,
        shopId: shop.id,
        price_per_page: Number(price),
        active: r.active !== false,
      }),
    });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error);
    setPriceRules((old) => old.map((x) => (x.id === r.id ? data.rule : x)));
    setMessage("Pricing rule updated.");
  }
  async function removePrice(r: PricingRule) {
    if (!confirm(`Delete ${r.paper_size} ${r.print_mode} ${r.paper_side}?`))
      return;
    const response = await fetch("/api/admin/pricing", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: r.id, shopId: shop.id }),
    });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error);
    setPriceRules((old) => old.filter((x) => x.id !== r.id));
    setMessage("Pricing rule deleted.");
  }
  async function saveShop() {
    if (
      !Number.isInteger(shopState.retention_minutes) ||
      shopState.retention_minutes < 1 ||
      shopState.retention_minutes > 129600
    )
      return setMessage("Enter 1 to 129600 whole minutes.");
    const response = await fetch("/api/admin/shop", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...shopState, shopId: shop.id }),
    });
    const data = await response.json();
    if (!response.ok) return setMessage(data.error);
    setShopState({ ...shopState, ...data.shop });
    setMessage("Shop settings saved.");
  }
  return (
    <div className="admin-layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Printer size={20} />
          </span>
          Printora
        </div>
        <a className="store-switch" href="/store-owner?view=stores">
          <Store size={18} />
          <span>
            <b>{shop.name}</b>
            <small>{role}</small>
          </span>
          <ChevronsUpDown size={16} />
        </a>
        <div className="nav">
          {[
            ["orders", FileText, "Orders"],
            ["reports", BarChart3, "Reports"],
            ["printers", Printer, "Printers"],
            ["pricing", Tags, "Pricing"],
            ["shop", Store, "Shop & QR"],
          ].map(([id, Icon, label]) => (
            <button
              type="button"
              aria-pressed={tab === id}
              key={String(id)}
              className={tab === id ? "active" : ""}
              onClick={() => setTab(String(id))}
            >
              <Icon size={17} />
              {String(label)}
            </button>
          ))}
        </div>
        <button className="signout" onClick={logout}>
          <LogOut size={15} /> Sign out
        </button>
      </aside>
      <main className="dashboard">
        <div className="toolbar dashhead">
          <div>
            <small className="dash-caption">{shop.name} / Dashboard</small>
            <h1>
              {tab === "orders"
                ? "Print orders"
                : tab === "shop"
                  ? "Shop & QR"
                  : tab[0].toUpperCase() + tab.slice(1)}
            </h1>
          </div>
          <div className="tools">
            {security && (
              <a className="primary" href="/admin/security">
                Set up Super Admin
              </a>
            )}
            {root && (
              <a className="secondary" href="/super-admin">
                Super Admin
              </a>
            )}
            <Appearance />
            <button className="connection" onClick={() => setTab("printers")}>
              <i className={online.length ? "ok" : ""} />
              {online.length
                ? online.length +
                  " printer" +
                  (online.length === 1 ? "" : "s") +
                  " online"
                : "Connect printer"}
            </button>
            <button
              className="secondary"
              disabled={refreshing}
              onClick={() => {
                setMessage("");
                start(() => router.refresh());
              }}
            >
              <RefreshCw
                size={16}
                className={refreshing ? "animate-spin" : ""}
              />
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>{" "}
        {editor && (
          <Editor
            order={editor}
            rules={pricing}
            close={() => edit(null)}
            saved={() => {
              edit(null);
              setMessage("Print settings saved.");
              router.refresh();
            }}
          />
        )}
        {message && <p className="notice">{message}</p>}
        {tab === "orders" && (
          <>
            <div className="stat-grid">
              <Stat label="Orders today" value={totals.today} />
              <Stat label="In progress" value={totals.active} />
              <Stat label="Completed today" value={totals.done} />
              <Stat
                label="Today’s sales"
                value={`₹${totals.sales.toFixed(2)}`}
              />
            </div>
            <section className="card queue">
              <div className="toolbar queue-top">
                <h2>
                  Order queue <span>{filtered.length}</span>
                </h2>
                <button className="secondary" onClick={exportCsv}>
                  <Download size={16} />
                  Export CSV
                </button>
              </div>
              <div className="filters">
                <label className="field">
                  Date
                  <input
                    className="input"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <label className="field">
                  Printer
                  <select
                    className="input"
                    value={chosen}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">
                      {online.length
                        ? "Default / first online"
                        : "No online printer"}
                    </option>
                    {chosen && !online.some((p) => p.id === chosen) && (
                      <option value={chosen}>Selection offline</option>
                    )}
                    {online.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="muted">
                    <Search size={14} /> Search
                  </span>
                  <input
                    className="input"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Order ID or customer"
                    type="search"
                  />
                </label>
                <label className="field">
                  <span className="muted">Status</span>
                  <select
                    className="input"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="all">All statuses</option>
                    {[
                      "submitted",
                      "pending",
                      "processing",
                      "printing",
                      "completed",
                      "failed",
                      "cancelled",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>
              {!filtered.length ? (
                <div className="blank">
                  <Inbox size={36} />
                  <h3>
                    {orders.length
                      ? "No matching orders"
                      : "Your queue is clear"}
                  </h3>
                  {orders.length ? (
                    <button
                      className="secondary"
                      onClick={() => {
                        setQuery("");
                        setStatus("all");
                        setDate("");
                      }}
                    >
                      Clear filters
                    </button>
                  ) : (
                    <>
                      <p>Share your store QR to receive the first order.</p>
                      <button
                        className="secondary"
                        onClick={() => setTab("shop")}
                      >
                        <QrCode size={17} />
                        View store QR
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Customer</th>
                        <th>Files</th>
                        <th>Print settings</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((o) => (
                        <tr key={o.id}>
                          <td>
                            <b>{o.public_id}</b>
                            <br />
                            <small>
                              {new Date(o.created_at).toLocaleString("en-IN", {
                                timeZone: "Asia/Kolkata",
                                day: "numeric",
                                month: "short",
                                hour: "numeric",
                                minute: "2-digit",
                              })}
                            </small>
                          </td>
                          <td>
                            {o.customer_name || "Walk-in"}
                            <br />
                            <small>{o.customer_mobile_masked || ""}</small>
                          </td>
                          <td>
                            {expired(o) ? (
                              <small>Document expired</small>
                            ) : o.delete_at && clock > 0 ? (
                              <small className="block">
                                Expires in{" "}
                                {Math.ceil(
                                  (Date.parse(o.delete_at) - clock) / 60000,
                                )}{" "}
                                min
                              </small>
                            ) : null}
                            {!expired(o) &&
                              o.order_files.map((f) => (
                                <div key={f.id}>
                                  <button
                                    className="secondary"
                                    style={{ padding: 6, margin: 2 }}
                                    onClick={() => openFile(o.id, f.id)}
                                  >
                                    <FileText size={15} />
                                    <span title={f.original_name}>
                                      {f.original_name}
                                    </span>
                                    <small>{f.page_count}p</small>
                                  </button>
                                  <button
                                    aria-label="Download file"
                                    onClick={() => openFile(o.id, f.id, false)}
                                  >
                                    <Download size={16} />
                                  </button>
                                </div>
                              ))}
                          </td>
                          <td>
                            {o.settings.paperSize} ·{" "}
                            {o.settings.mode === "bw" ? "B&W" : "Color"} ·{" "}
                            {o.settings.copies}x
                            <br />
                            <small>
                              {o.settings.side} · {o.settings.orientation} ·{" "}
                              {o.settings.pageRange}
                            </small>
                            <br />
                            {o.special_instructions}
                          </td>
                          <td>
                            ₹
                            {Number(
                              o.final_amount ?? o.estimated_amount,
                            ).toFixed(2)}
                          </td>
                          <td>
                            <span className="badge" data-status={o.status}>
                              {o.status}
                            </span>
                            {latest(o) && (
                              <small className="block">
                                {latest(o).status === "failed"
                                  ? latest(o).bridge_message?.startsWith(
                                      "Blank print",
                                    )
                                    ? "Blank print blocked. Check pages."
                                    : "Print failed. Check files and printer."
                                  : latest(o).status}
                              </small>
                            )}
                          </td>
                          <td>
                            <div
                              style={{
                                display: "flex",
                                gap: 6,
                                flexWrap: "wrap",
                              }}
                            >
                              {role !== "viewer" &&
                                !expired(o) &&
                                ["pending", "failed"].includes(o.status) && (
                                  <>
                                    <button
                                      disabled={busy}
                                      className="secondary"
                                      style={{ padding: 8 }}
                                      onClick={() => edit(o)}
                                    >
                                      <Pencil size={13} /> Edit
                                    </button>
                                    <button
                                      disabled={busy}
                                      className="primary"
                                      style={{ padding: 8 }}
                                      onClick={() =>
                                        perform(() => printOrder(o))
                                      }
                                    >
                                      <Printer size={14} /> Print
                                    </button>
                                  </>
                                )}
                              {role !== "viewer" &&
                                !expired(o) &&
                                !working(o) &&
                                ["completed", "printing"].includes(o.status) &&
                                o.print_jobs.some(
                                  (j) => j.status === "spooled",
                                ) && (
                                  <button
                                    className="primary"
                                    style={{ padding: 8 }}
                                    disabled={busy}
                                    onClick={() =>
                                      perform(() => printOrder(o, true))
                                    }
                                  >
                                    <Printer size={14} /> Reprint
                                  </button>
                                )}
                              {role !== "viewer" &&
                                !working(o) &&
                                o.status === "printing" &&
                                o.print_jobs.some(
                                  (j) => j.status === "spooled",
                                ) && (
                                  <button
                                    className="secondary"
                                    style={{ padding: 8 }}
                                    disabled={busy}
                                    onClick={() =>
                                      perform(() => updateOrder(o, "completed"))
                                    }
                                  >
                                    Verify done
                                  </button>
                                )}
                              {role !== "viewer" &&
                                ["pending", "failed"].includes(o.status) && (
                                  <button
                                    className="danger"
                                    style={{ padding: 8 }}
                                    disabled={busy}
                                    onClick={() =>
                                      perform(() => updateOrder(o, "cancelled"))
                                    }
                                  >
                                    Cancel
                                  </button>
                                )}
                              {o.status === "cancelled" &&
                                ["owner", "admin"].includes(role) && (
                                  <button
                                    disabled={busy}
                                    className="danger"
                                    onClick={() => perform(() => remove(o))}
                                  >
                                    Delete
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
        {tab === "reports" && (
          <div className="card card-pad">
            <h2>Monthly sales ₹{totals.month.toFixed(2)}</h2>
            <p>Recent 500 orders · IST</p>
            <div className="stat-grid">
              <Stat label="Total orders" value={orders.length} />
              <Stat label="Completed" value={stats.done} />
              <Stat
                label="Color jobs"
                value={orders.filter((o) => o.settings.mode === "color").length}
              />
              <Stat
                label="B&W jobs"
                value={orders.filter((o) => o.settings.mode === "bw").length}
              />
            </div>
            <button
              className="primary"
              onClick={exportCsv}
              style={{ marginTop: 20 }}
            >
              <Download size={16} />
              Export filtered CSV
            </button>
          </div>
        )}
        {tab === "printers" && (
          <div className="card card-pad">
            <h2>Windows printers</h2>
            {role === "owner" && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => perform(pair)}
              >
                {busy ? "Preparing ZIP…" : "Download printer ZIP · 69 MB"}
              </button>
            )}
            <p className="muted">
              {role === "owner"
                ? "On your Windows x64 printer PC, extract the entire ZIP and open Start-Printora.cmd. Keep the window open. Each ZIP is private to this store."
                : "Ask the store owner to run Printora Connect on the printer PC."}
            </p>
            <button
              className="secondary my-3"
              onClick={() => {
                setTab("orders");
                setMessage("");
                router.refresh();
              }}
            >
              ← Orders · {online.length} online
            </button>
            {printerRows.length ? (
              printerRows.map((p) => (
                <div className="file-row" key={p.id}>
                  <Printer />
                  <div>
                    <strong>{p.name}</strong>
                    <small>
                      {p.available ? "Available" : "Disabled"} ·{" "}
                      {p.online &&
                      p.last_seen_at &&
                      new Date().getTime() - Date.parse(p.last_seen_at) < 100000
                        ? "Online"
                        : "Offline"}{" "}
                      {p.is_default ? "· Default" : ""}
                    </small>
                  </div>
                  {["owner", "admin"].includes(role) && (
                    <button
                      className="secondary"
                      onClick={() => editPrinter(p)}
                    >
                      Manage
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p className="notice">
                No printer synced yet. Install and pair the Windows Bridge.
              </p>
            )}
          </div>
        )}
        {tab === "pricing" && (
          <div className="card card-pad">
            <div className="toolbar">
              <div>
                <h2>Pricing rules</h2>
                <p className="muted">
                  Rates are used by the server-side estimate calculator.
                </p>
              </div>
              {["owner", "admin"].includes(role) && (
                <button className="primary" onClick={addPrice}>
                  Add rule
                </button>
              )}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Paper</th>
                    <th>Mode</th>
                    <th>Side</th>
                    <th>Per page</th>
                    <th>Duplex multiplier</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {priceRules.map((r, i) => (
                    <tr key={r.id || i}>
                      <td>{r.paper_size}</td>
                      <td>{r.print_mode}</td>
                      <td>{r.paper_side}</td>
                      <td>₹{Number(r.price_per_page).toFixed(2)}</td>
                      <td>{r.duplex_multiplier}</td>
                      <td>
                        {["owner", "admin"].includes(role) && (
                          <>
                            <button
                              className="secondary"
                              style={{ padding: 7 }}
                              onClick={() => editPrice(r)}
                            >
                              Edit
                            </button>{" "}
                            <button
                              className="danger"
                              style={{ padding: 7 }}
                              onClick={() => removePrice(r)}
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {tab === "shop" && (
          <div className="card card-pad">
            <QrCode size={40} color="#ef6c24" />
            <h2>Customer portal & shop</h2>
            <Poster {...shop} />
            <button
              className="secondary"
              onClick={() =>
                navigator.clipboard.writeText(
                  location.origin + "/print/" + shop.slug,
                )
              }
            >
              Copy URL
            </button>
            <hr
              style={{
                border: 0,
                borderTop: "1px solid #eee",
                margin: "24px 0",
              }}
            />
            <div className="form-grid">
              <label className="field">
                <span>Name</span>
                <input
                  className="input"
                  value={shopState.name}
                  onChange={(e) =>
                    setShopState({ ...shopState, name: e.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>Phone</span>
                <input
                  className="input"
                  value={shopState.phone || ""}
                  onChange={(e) =>
                    setShopState({ ...shopState, phone: e.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>Address</span>
                <input
                  className="input"
                  value={shopState.address || ""}
                  onChange={(e) =>
                    setShopState({ ...shopState, address: e.target.value })
                  }
                />
              </label>
              <label className="field">
                <span>Auto-delete files after (minutes)</span>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="129600"
                  value={shopState.retention_minutes || ""}
                  onChange={(e) =>
                    setShopState({
                      ...shopState,
                      retention_minutes: Number(e.target.value),
                    })
                  }
                />
              </label>
            </div>
            <p>
              Default 10 minutes. Starts after Windows accepts the job,
              cancellation or failure. Existing deadlines stay unchanged. Bills
              are kept.
            </p>
            <label style={{ display: "flex", gap: 8, margin: "15px 0" }}>
              <input
                type="checkbox"
                checked={shopState.portal_enabled}
                onChange={(e) =>
                  setShopState({
                    ...shopState,
                    portal_enabled: e.target.checked,
                  })
                }
              />{" "}
              Customer portal enabled
            </label>
            {["owner", "admin"].includes(role) && (
              <button className="primary" onClick={saveShop}>
                Save shop settings
              </button>
            )}
          </div>
        )}
        <Contact />
      </main>
    </div>
  );
}
function Stat({ label, value }: { label: string; value: string | number }) {
  const Icon = label.includes("sales")
    ? IndianRupee
    : label.includes("Completed")
      ? CircleCheck
      : label === "In progress"
        ? Clock3
        : Layers;
  return (
    <div className="card stat">
      <i>
        <Icon size={21} />
      </i>
      <span className="muted">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
