"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import AuthShell, { AuthHeading } from "@/components/AuthShell";
import { Alert, Spinner } from "@/components/ui";
import { api } from "@/lib/api";

function ResetForm() {
  const token = useSearchParams().get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) return setError("The passwords do not match.");
    setLoading(true);
    try {
      const data = await api<{ message?: string }>("/api/auth/reset-password", { method: "POST", auth: false, body: { token, password } });
      setMessage(data.message ?? "Your password has been updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to reset your password. Please request a new link.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <>
        <AuthHeading eyebrow="Account recovery" title="Link incomplete" />
        <Alert>This reset link is missing its token. <Link href="/forgot-password" className="font-semibold underline">Request a new link</Link>.</Alert>
      </>
    );
  }

  if (message) {
    return (
      <>
        <AuthHeading eyebrow="All done" title="Password updated" text={message} />
        <Link href="/login" className="btn btn-primary">Sign in</Link>
      </>
    );
  }

  return (
    <>
      <AuthHeading eyebrow="Account recovery" title="Choose a new password" />
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="new-password" className="label">New password</label>
          <input id="new-password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} className="field" />
        </div>
        <div>
          <label htmlFor="confirm-password" className="label">Confirm new password</label>
          <input id="confirm-password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="field" />
        </div>
        {error && <Alert>{error}</Alert>}
        <button type="submit" disabled={loading} className="btn btn-primary btn-block !min-h-12">
          {loading ? <><Spinner /> Updating…</> : "Set new password"}
        </button>
      </form>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell portal="customer">
      <Suspense fallback={<Spinner className="h-6 w-6" />}>
        <ResetForm />
      </Suspense>
    </AuthShell>
  );
}
