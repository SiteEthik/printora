"use client";
import Link from "next/link";
export default function AdminError({
  reset,
  error,
}: {
  reset: () => void;
  error: Error & { digest?: string };
}) {
  return (
    <main className="shell entrance grid min-h-screen place-items-center">
      <section className="card card-pad max-w-md">
        <h1>Dashboard unavailable</h1>
        <p className="muted">
          We could not read your store data. Retry, or sign in again. If this
          continues, check the production Supabase keys and Printora database
          migration.
        </p>
        {error.digest && (
          <p className="notice">Support reference {error.digest}</p>
        )}
        <div className="flex gap-3">
          <button className="primary" onClick={reset}>
            Try again
          </button>
          <Link className="secondary" href="/admin/login">
            Sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
