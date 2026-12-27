"use client";
import { Appearance } from "../../brand";
import Link from "next/link";
import { FormEvent, useState, Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function Login() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <LoginForm />
    </Suspense>
  );
}
function LoginForm() {
  const params = useSearchParams();
  const [signup, toggle] = useState(params.get("create") === "1");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    )
      return;
    const client = createClient();
    void client.auth.getUser().then(({ data }) => {
      if (data.user?.email_confirmed_at)
        location.replace(
          (params.get("changed") || params.get("portal") === "platform")
            ? "/super-admin"
            : params.get("create") === "1" ? "/store-owner?view=create" : params.get("portal") === "owner" ? "/store-owner" : "/admin",
        );
    });
  }, [params]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      if (signup) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: location.origin + "/auth/callback" },
        });
        if (error) throw error;
        if (!data.session) {
          toggle(false);
          setError("Check your inbox to confirm your account, then sign in.");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
      }
      window.location.replace(
        signup
          ? "/store-owner?view=create"
          : (params.get("changed") || params.get("portal") === "platform")
            ? "/super-admin"
            : params.get("portal") === "owner" ? "/store-owner" : "/admin",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main
      className="shell entrance"
      style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}
    >
      <form
        className="card card-pad"
        style={{ width: "min(430px,100%)" }}
        onSubmit={submit}
      >
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Printer />
          </span>
          Printora
        </Link>
        <Appearance />
        <h1>{signup ? "Create your account" : "Welcome back"}</h1>
        <p className="muted">Use your verified shop email.</p>
        {params.get("changed") && (
          <p className="notice">
            Password changed. Sign in once with your new password to open Super
            Admin.
          </p>
        )}
        {params.get("confirm") && (
          <p className="notice">
            Sign in with your confirmed email. If needed, open the latest
            confirmation link in the browser you registered with.
          </p>
        )}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            className="input"
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="password">Password</label>
          <input
            className="input"
            id="password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && <p className="notice error">{error}</p>}
        <button
          className="primary"
          disabled={busy}
          style={{ width: "100%", marginTop: 16 }}
        >
          {busy ? "Please wait…" : signup ? "Register" : "Sign in"}
        </button>
        <button
          type="button"
          className="secondary mt-4 w-full"
          onClick={() => {
            toggle(!signup);
            setError("");
          }}
        >
          {signup
            ? "Already registered? Sign in"
            : "New here? Create your store"}
        </button>
      </form>
    </main>
  );
}
