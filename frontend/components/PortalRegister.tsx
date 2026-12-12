"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AuthShell, { AuthHeading, type PortalType } from "@/components/AuthShell";
import Icon from "@/components/Icons";
import { Alert, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

type RegisterPortal = Exclude<PortalType, "admin">;

const CONFIG: Record<RegisterPortal, { eyebrow: string; title: string; subtitle: string; button: string; endpoint: string; loginHref: string; loginText: string }> = {
  customer: { eyebrow: "Join DressSync", title: "Create your account", subtitle: "Save favourites, check out faster and get styled by AI.", button: "Create account", endpoint: "/api/auth/register", loginHref: "/login", loginText: "Already have an account?" },
  seller: { eyebrow: "Sell on DressSync", title: "Register your store", subtitle: "Apply in a minute. We review every store before it goes live.", button: "Submit application", endpoint: "/api/auth/seller/register", loginHref: "/seller/login", loginText: "Already registered?" },
  delivery: { eyebrow: "Delivery partners", title: "Join our network", subtitle: "Tell us about yourself and we’ll be in touch once you’re approved.", button: "Submit application", endpoint: "/api/auth/delivery/register", loginHref: "/delivery/login", loginText: "Already registered?" },
};

type RegisterResponse = { email?: string; message?: string; expires_in?: number; resend_cooldown?: number };

export default function PortalRegister({ portal }: { portal: RegisterPortal }) {
  const c = CONFIG[portal];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [storeName, setStoreName] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [expiresIn, setExpiresIn] = useState(0);
  const [resendWait, setResendWait] = useState(0);

  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => {
      setExpiresIn((n) => Math.max(0, n - 1));
      setResendWait((n) => Math.max(0, n - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [pending]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setMessage("");
    setLoading(true);
    try {
      const body: Record<string, string> = { name: name.trim(), email: email.trim().toLowerCase(), password };
      if (portal === "seller") body.store_name = storeName.trim();
      if (portal !== "seller") body.phone = phone.trim();
      const data = await api<RegisterResponse>(c.endpoint, { method: "POST", auth: false, body });
      setPassword("");
      if (portal === "customer") {
        setPending(true);
        setExpiresIn(data.expires_in ?? 300);
        setResendWait(data.resend_cooldown ?? 60);
        setStatus(data.message ?? "We’ve sent a 6-digit code to your email.");
      } else {
        setDone(true);
        setMessage(data.message ?? "Application submitted. Your account is pending approval.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setMessage("");
    setStatus("");
    setLoading(true);
    try {
      const data = await api<{ message?: string }>("/api/auth/verify-email", { method: "POST", auth: false, body: { email: email.trim().toLowerCase(), otp } });
      setPending(false);
      setDone(true);
      setMessage(data.message ?? "Email verified. You can now sign in.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That code could not be verified.");
    } finally {
      setLoading(false);
    }
  }

  async function resend() {
    if (loading || resendWait > 0) return;
    setMessage("");
    setLoading(true);
    try {
      const data = await api<RegisterResponse>("/api/auth/resend-verification", { method: "POST", auth: false, body: { email: email.trim().toLowerCase() } });
      setExpiresIn(data.expires_in ?? 300);
      setResendWait(data.resend_cooldown ?? 60);
      setStatus(data.message ?? "A new code is on its way.");
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) setResendWait(60);
      setMessage(error instanceof Error ? error.message : "A new code could not be requested.");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <AuthShell portal={portal}>
        <div className="text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#e8f7f0] text-success"><Icon name="check" size={30} /></span>
          <h1 className="display mt-6 text-5xl">{portal === "customer" ? "You’re all set" : "Application received"}</h1>
          <p className="mt-3 text-muted">{message}</p>
          <Link href={c.loginHref} className="btn btn-primary mt-8">Go to sign in</Link>
        </div>
      </AuthShell>
    );
  }

  if (pending) {
    return (
      <AuthShell portal={portal}>
        <AuthHeading eyebrow="Verify your email" title="Enter your code" text={`We sent a 6-digit code to ${email.trim().toLowerCase()}.`} />
        <form onSubmit={verify} className="space-y-5">
          <div>
            <label htmlFor="otp" className="label">Verification code</label>
            <input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="123456" className="field text-center text-2xl tracking-[0.5em]" />
            <p className="mt-2 text-xs text-muted">{expiresIn > 0 ? `Code expires in ${Math.floor(expiresIn / 60)}:${String(expiresIn % 60).padStart(2, "0")}` : "This code has expired. Request a new one."}</p>
          </div>
          {status && <Alert tone="info">{status}</Alert>}
          {message && <Alert>{message}</Alert>}
          <button type="submit" disabled={loading || otp.length !== 6 || expiresIn === 0} className="btn btn-primary btn-block !min-h-12">
            {loading ? <><Spinner /> Verifying…</> : "Verify email"}
          </button>
        </form>
        <button type="button" onClick={() => void resend()} disabled={loading || resendWait > 0} className="mt-4 w-full py-2 text-sm font-semibold text-violet hover:underline disabled:text-muted disabled:no-underline">
          {resendWait > 0 ? `Resend code in ${resendWait}s` : "Resend code"}
        </button>
      </AuthShell>
    );
  }

  return (
    <AuthShell portal={portal}>
      <AuthHeading eyebrow={c.eyebrow} title={c.title} text={c.subtitle} />
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="name" className="label">Full name</label>
          <input id="name" required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="field" />
        </div>
        {portal === "seller" && (
          <div>
            <label htmlFor="store" className="label">Store name</label>
            <input id="store" required minLength={2} maxLength={150} value={storeName} onChange={(e) => setStoreName(e.target.value)} className="field" />
          </div>
        )}
        <div>
          <label htmlFor="email" className="label">Email address</label>
          <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
        </div>
        {portal !== "seller" && (
          <div>
            <label htmlFor="phone" className="label">Mobile number</label>
            <input id="phone" type="tel" required autoComplete="tel" inputMode="tel" placeholder={portal === "customer" ? "10-digit Indian mobile number" : "Phone number"} pattern={portal === "customer" ? "(\\+91)?[6-9][0-9]{9}" : undefined} value={phone} onChange={(e) => setPhone(e.target.value)} className="field" />
          </div>
        )}
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input id="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="field" />
          <p className="mt-1.5 text-xs text-muted">At least 8 characters.</p>
        </div>
        {message && <Alert>{message}</Alert>}
        <button type="submit" disabled={loading} className="btn btn-primary btn-block !min-h-12">
          {loading ? <><Spinner /> Please wait…</> : c.button}
        </button>
      </form>
      <p className="mt-8 text-center text-sm text-muted">
        {c.loginText} <Link href={c.loginHref} className="font-semibold text-ink underline underline-offset-4">Sign in</Link>
      </p>
    </AuthShell>
  );
}
