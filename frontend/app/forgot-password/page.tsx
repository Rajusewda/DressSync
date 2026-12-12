"use client";

import Link from "next/link";
import { useState } from "react";
import AuthShell, { AuthHeading } from "@/components/AuthShell";
import Icon from "@/components/Icons";
import { Alert, Spinner } from "@/components/ui";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const data = await api<{ message?: string }>("/api/auth/forgot-password", { method: "POST", auth: false, body: { email: email.trim().toLowerCase() } });
      setMessage(data.message ?? "If an account exists for that email, a reset link is on its way.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "We could not submit your request. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (message) {
    return (
      <AuthShell portal="customer">
        <div className="text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#e8f7f0] text-success"><Icon name="check" size={30} /></span>
          <h1 className="display mt-6 text-5xl">Check your inbox</h1>
          <p className="mt-3 text-muted">{message}</p>
          <p className="mt-2 text-sm text-muted">The link expires in 30 minutes. Didn’t get it? Check your spam folder or try again.</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/login" className="btn btn-primary">Back to sign in</Link>
            <button type="button" className="btn btn-outline" onClick={() => setMessage("")}>Use another email</button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell portal="customer">
      <AuthHeading eyebrow="Account recovery" title="Forgot your password?" text="Enter your email and we’ll send you a link to choose a new one." />
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="email" className="label">Email address</label>
          <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
        </div>
        {error && <Alert>{error}</Alert>}
        <button type="submit" disabled={loading || !email} className="btn btn-primary btn-block !min-h-12">
          {loading ? <><Spinner /> Sending…</> : "Send reset link"}
        </button>
      </form>
      <p className="mt-8 text-center text-sm"><Link href="/login" className="font-semibold underline underline-offset-4">Back to sign in</Link></p>
    </AuthShell>
  );
}
