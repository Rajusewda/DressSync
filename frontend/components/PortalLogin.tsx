"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import AuthShell, { AuthHeading, type PortalType } from "@/components/AuthShell";
import Icon from "@/components/Icons";
import { Alert, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { getSafeNextPath, PORTAL_HOME, saveSession, type Session } from "@/lib/auth";

const CONFIG: Record<PortalType, { eyebrow: string; title: string; subtitle: string; button: string; endpoint: string; registerText: string; registerLabel: string; registerHref: string }> = {
  customer: { eyebrow: "Welcome back", title: "Sign in", subtitle: "Pick up where you left off.", button: "Sign in", endpoint: "/api/auth/login", registerText: "New to DressSync?", registerLabel: "Create account", registerHref: "/register" },
  seller: { eyebrow: "Seller portal", title: "Welcome, seller", subtitle: "Sign in to manage your store.", button: "Sign in to your store", endpoint: "/api/auth/seller/login", registerText: "Ready to start selling?", registerLabel: "Register your store", registerHref: "/seller/register" },
  delivery: { eyebrow: "Delivery partners", title: "Welcome back", subtitle: "Your next delivery starts here.", button: "Sign in", endpoint: "/api/auth/delivery/login", registerText: "Want to join our network?", registerLabel: "Register now", registerHref: "/delivery/register" },
  admin: { eyebrow: "Restricted", title: "Admin sign in", subtitle: "Authorised access only.", button: "Admin sign in", endpoint: "/api/auth/admin/login", registerText: "", registerLabel: "", registerHref: "" },
};

type LoginResponse = { access_token?: string; refresh_token?: string; user?: Session };

export default function PortalLogin({ portal }: { portal: PortalType }) {
  const router = useRouter();
  const c = CONFIG[portal];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    setMessage("");
    setLoading(true);
    try {
      const data = await api<LoginResponse>(c.endpoint, {
        method: "POST",
        auth: false,
        body: { email: email.trim().toLowerCase(), password },
      });
      if (!data?.access_token || !data?.refresh_token || data.user?.role !== portal) {
        setMessage("Unable to validate the login response.");
        return;
      }
      saveSession(data.access_token, data.refresh_token, data.user);
      setPassword("");
      const next = portal === "customer" ? getSafeNextPath(new URLSearchParams(window.location.search).get("next")) : null;
      router.replace(next || PORTAL_HOME[portal]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell portal={portal}>
      <AuthHeading eyebrow={c.eyebrow} title={c.title} text={c.subtitle} />
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label htmlFor="email" className="label">Email address</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="field" />
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="password" className="label !mb-0">Password</label>
            {portal === "customer" && <Link href="/forgot-password" className="text-xs font-medium text-violet hover:underline">Forgot password?</Link>}
          </div>
          <div className="relative">
            <input id="password" type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" className="field pr-12" />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-mist hover:text-ink">
              <Icon name="eye" size={18} />
            </button>
          </div>
        </div>
        {message && <Alert>{message}</Alert>}
        <button type="submit" disabled={loading || !email || !password} className="btn btn-primary btn-block !min-h-12">
          {loading ? <><Spinner /> Signing in…</> : c.button}
        </button>
      </form>

      {c.registerHref && (
        <p className="mt-8 text-center text-sm text-muted">
          {c.registerText} <Link href={c.registerHref} className="font-semibold text-ink underline underline-offset-4">{c.registerLabel}</Link>
        </p>
      )}
      {portal === "customer" && (
        <p className="mt-3 text-center text-xs text-muted">
          Selling on DressSync? <Link href="/seller/login" className="underline underline-offset-2 hover:text-ink">Seller sign in</Link>
        </p>
      )}
    </AuthShell>
  );
}
