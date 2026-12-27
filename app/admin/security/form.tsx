"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Appearance } from "../../brand";
export default function Form({ refresh }: { refresh: boolean }) {
  const [busy, set] = useState(false),
    [msg, say] = useState("");
  return (
    <main className="shell entrance grid place-items-center min-h-screen">
      <form
        className="card card-pad grid gap-4 max-w-md"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const f = new FormData(e.currentTarget);
          if (f.get("next") !== f.get("confirm"))
            return say("New passwords must match.");
          set(true);
          say("");
          try {
            if (!refresh) {
              const response = await fetch("/api/admin/security", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  current: f.get("current"),
                  password: f.get("next"),
                }),
              });
              const result = await response.json();
              if (!response.ok) {
                say(result.error);
                return;
              }
            }
            await createClient().auth.signOut();
            location.replace("/admin/login?changed=1");
          } catch {
            say("Connection interrupted. Sign in again to check your account.");
          } finally {
            set(false);
          }
        }}
      >
        <div className="toolbar">
          <a href="/admin">← Dashboard</a>
          <Appearance />
        </div>
        <h1>Super Admin</h1>
        {refresh ? (
          <p>Start a fresh session to access subscription approvals.</p>
        ) : (
          <>
            <p>
              Change your password to unlock store approvals. Use a unique
              password with at least 12 characters.
            </p>
            <label>
              Current password
              <input
                type="password"
                className="input"
                name="current"
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              New password
              <input
                type="password"
                className="input"
                name="next"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
              />
            </label>
            <label>
              Confirm new password
              <input
                type="password"
                className="input"
                name="confirm"
                autoComplete="new-password"
                required
              />
            </label>
          </>
        )}
        {msg && (
          <p role="alert" className="notice error">
            {msg}
          </p>
        )}
        <button disabled={busy} className="primary">
          {busy
            ? "Please wait…"
            : refresh
              ? "Sign out"
              : "Change password & sign out"}
        </button>
      </form>
    </main>
  );
}
