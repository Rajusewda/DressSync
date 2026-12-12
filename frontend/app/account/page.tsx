"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AddressManager from "@/components/account/AddressManager";
import Icon, { type IconName } from "@/components/Icons";
import ProductCard from "@/components/ProductCard";
import ProductImage from "@/components/ProductImage";
import RequireAuth from "@/components/RequireAuth";
import SiteLayout from "@/components/SiteLayout";
import { Alert, EmptyState, ErrorState, Skeleton, Spinner, StatusBadge } from "@/components/ui";
import { api, isNetworkError } from "@/lib/api";
import { clearSession, logout } from "@/lib/auth";
import { cn, formatDate, formatINR } from "@/lib/format";
import { useWishlistIds } from "@/lib/hooks";
import { readWishlist } from "@/lib/store";

const SECTIONS: { id: string; label: string; icon: IconName }[] = [
  { id: "overview", label: "Overview", icon: "chart" },
  { id: "profile", label: "Personal information", icon: "user" },
  { id: "orders", label: "Orders", icon: "package" },
  { id: "wishlist", label: "Wishlist", icon: "heart" },
  { id: "addresses", label: "Addresses", icon: "pin" },
  { id: "payments", label: "Payments", icon: "card" },
  { id: "security", label: "Login & security", icon: "lock" },
];

type Profile = { name?: string; email?: string; phone?: string | null };
type SessionRow = { id: number; created_at: string; last_used_at?: string | null; expires_at: string };
type OrderItem = { product_id: string; product_name: string; image_url?: string | null; quantity: number; selected_size?: string | null; selected_color?: string | null; unit_price: number; line_total: number };
type Order = { id: number; order_number: string; created_at: string; status: string; subtotal: number; shipping_amount: number; total_amount: number; payment_status?: string; items_count?: number; items: OrderItem[] };
type OrderDetail = Order & {
  payment?: { provider: string; status: string; payment_id?: string | null } | null;
  delivery?: { recipient_name: string; phone: string; address_line1: string; address_line2?: string | null; landmark?: string | null; city: string; state: string; postal_code: string; country: string };
};

function Panel({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="display text-4xl">{title}</h2>
      {text && <p className="mt-2 text-muted">{text}</p>}
      <div className="mt-8">{children}</div>
    </div>
  );
}

function Orders() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [network, setNetwork] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    api<Order[]>("/api/orders/my")
      .then((d) => active && setOrders(Array.isArray(d) ? d : []))
      .catch((e: Error) => { if (active) { setError(e.message); setNetwork(isNetworkError(e)); } });
    return () => { active = false; };
  }, [tick]);

  async function open(id: number) {
    setLoadingId(id);
    try {
      setDetail(await api<OrderDetail>(`/api/orders/${id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load order details.");
    } finally {
      setLoadingId(null);
    }
  }

  if (error && !orders) return <ErrorState compact message={error} network={network} onRetry={() => { setError(""); setTick((n) => n + 1); }} />;
  if (!orders) return <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>;
  if (!orders.length) return <EmptyState icon="package" title="No orders yet" text="When you place an order it will show up here." action={{ href: "/shop", label: "Start shopping" }} />;

  return (
    <>
      {error && <Alert className="mb-4">{error}</Alert>}
      <ul className="space-y-4">
        {orders.map((o) => (
          <li key={o.id} className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-mist px-5 py-3.5 text-sm">
              <div><p className="font-semibold">{o.order_number}</p><p className="text-xs text-muted">{formatDate(o.created_at)}</p></div>
              <div className="flex items-center gap-3"><StatusBadge status={o.status} /><span className="font-semibold">{formatINR(o.total_amount)}</span></div>
            </div>
            <div className="flex flex-wrap items-center gap-4 p-5">
              <div className="flex -space-x-3">
                {o.items.slice(0, 4).map((i) => (
                  <div key={`${i.product_id}-${i.selected_size}-${i.selected_color}`} className="h-16 w-12 overflow-hidden rounded-lg border-2 border-white bg-mist"><ProductImage src={i.image_url} alt={i.product_name} /></div>
                ))}
              </div>
              <p className="flex-1 text-sm text-muted">{o.items_count ?? o.items.length} item(s) · Payment {o.payment_status ?? "—"}</p>
              <button type="button" disabled={loadingId === o.id} onClick={() => open(o.id)} className="btn btn-outline btn-sm">{loadingId === o.id ? <Spinner className="h-4 w-4" /> : "View details"}</button>
            </div>
          </li>
        ))}
      </ul>

      {detail && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Order ${detail.order_number}`}>
          <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/50" onClick={() => setDetail(null)} />
          <div className="animate-pop relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-6 sm:rounded-3xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div><p className="eyebrow">Order</p><h3 className="display text-3xl">{detail.order_number}</h3></div>
              <button type="button" aria-label="Close" className="btn btn-ghost !min-h-9 !w-9 !px-0" onClick={() => setDetail(null)}><Icon name="close" size={18} /></button>
            </div>
            <div className="mt-2 flex items-center gap-2"><StatusBadge status={detail.status} />{detail.payment && <StatusBadge status={detail.payment.status} />}</div>
            <ul className="mt-6 divide-y divide-line">
              {detail.items.map((i, idx) => (
                <li key={idx} className="flex gap-4 py-4">
                  <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-mist"><ProductImage src={i.image_url} alt={i.product_name} /></div>
                  <div className="min-w-0 flex-1 text-sm">
                    <Link href={`/product/${encodeURIComponent(i.product_id)}`} className="font-medium hover:text-violet">{i.product_name}</Link>
                    <p className="text-muted">{[i.selected_size, i.selected_color].filter(Boolean).join(" · ")} × {i.quantity}</p>
                  </div>
                  <p className="text-sm font-medium">{formatINR(i.line_total)}</p>
                </li>
              ))}
            </ul>
            <dl className="mt-2 space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatINR(detail.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{detail.shipping_amount ? formatINR(detail.shipping_amount) : "Free"}</dd></div>
              <div className="flex justify-between text-base font-semibold"><dt>Total</dt><dd>{formatINR(detail.total_amount)}</dd></div>
            </dl>
            {detail.delivery && (
              <div className="mt-6 rounded-2xl bg-mist p-4 text-sm">
                <p className="font-semibold">Delivering to</p>
                <p className="mt-1 text-ink-soft">{detail.delivery.recipient_name}, {[detail.delivery.address_line1, detail.delivery.address_line2, detail.delivery.landmark].filter(Boolean).join(", ")}, {detail.delivery.city}, {detail.delivery.state} {detail.delivery.postal_code}</p>
                <p className="text-muted">Phone {detail.delivery.phone}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Security() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [sessionError, setSessionError] = useState("");
  const [sessionMsg, setSessionMsg] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api<SessionRow[]>("/api/account/sessions")
      .then((d) => active && setSessions(Array.isArray(d) ? d : []))
      .catch((e: Error) => active && setSessionError(e.message));
    return () => { active = false; };
  }, []);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPwError("");
    setPwMsg("");
    if (next !== confirm) return setPwError("New password and confirmation do not match.");
    setSaving(true);
    try {
      const d = await api<{ message?: string }>("/api/account/change-password", { method: "POST", body: { current_password: current, new_password: next } });
      setPwMsg(d.message || "Password changed. Please sign in again.");
      setCurrent(""); setNext(""); setConfirm("");
      clearSession();
      setTimeout(() => router.replace("/login"), 1200);
    } catch (err) {
      setPwError(err instanceof Error ? err.message : "Unable to change password.");
    } finally {
      setSaving(false);
    }
  }

  async function revoke(id: number) {
    try {
      const d = await api<{ message?: string }>(`/api/account/sessions/${id}`, { method: "DELETE" });
      setSessions((list) => (list ?? []).filter((s) => s.id !== id));
      setSessionMsg(d.message || "Session revoked.");
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : "Unable to revoke session.");
    }
  }

  async function revokeAll() {
    if (!window.confirm("This will sign you out on all devices. Continue?")) return;
    try {
      await api("/api/account/sessions/revoke-all", { method: "POST" });
      clearSession();
      router.replace("/login");
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : "Unable to revoke sessions.");
    }
  }

  return (
    <div className="space-y-12">
      <section>
        <h3 className="text-lg font-semibold">Change password</h3>
        <form onSubmit={changePassword} className="mt-4 max-w-md space-y-4">
          <div><label htmlFor="cur" className="label">Current password</label><input id="cur" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className="field" /></div>
          <div><label htmlFor="new" className="label">New password</label><input id="new" type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className="field" /></div>
          <div><label htmlFor="conf" className="label">Confirm new password</label><input id="conf" type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} className="field" /></div>
          {pwError && <Alert>{pwError}</Alert>}
          {pwMsg && <Alert tone="success">{pwMsg}</Alert>}
          <button type="submit" disabled={saving} className="btn btn-primary">{saving ? <Spinner /> : "Update password"}</button>
        </form>
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Active sessions</h3>
          {!!sessions?.length && <button type="button" onClick={revokeAll} className="btn btn-outline btn-sm">Sign out everywhere</button>}
        </div>
        <div className="mt-4 space-y-3">
          {sessionError && <Alert>{sessionError}</Alert>}
          {sessionMsg && <Alert tone="success">{sessionMsg}</Alert>}
          {!sessions && !sessionError && <Skeleton className="h-16" />}
          {sessions?.map((s) => (
            <div key={s.id} className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div><p className="font-medium">Signed in {formatDate(s.created_at)}</p><p className="text-xs text-muted">Last used {formatDate(s.last_used_at || s.created_at)} · expires {formatDate(s.expires_at)}</p></div>
              <button type="button" onClick={() => revoke(s.id)} className="btn btn-ghost btn-sm text-danger">Revoke</button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function ProfileForm({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const [name, setName] = useState(profile.name || "");
  const [phone, setPhone] = useState(profile.phone || "");
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const payload: { name: string; phone?: string } = { name: name.trim() };
      if (phone.trim()) payload.phone = phone.trim();
      const data = await api<Profile>("/api/account/profile", { method: "PATCH", body: payload });
      onSaved({ ...profile, ...data });
      setMsg({ tone: "success", text: "Profile updated." });
    } catch (err) {
      setMsg({ tone: "error", text: err instanceof Error ? err.message : "Unable to update profile." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="max-w-md space-y-4">
      <div><label htmlFor="pn" className="label">Full name</label><input id="pn" required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className="field" /></div>
      <div><label htmlFor="pe" className="label">Email</label><input id="pe" value={profile.email || ""} disabled className="field bg-mist" /><p className="mt-1 text-xs text-muted">Email cannot be changed.</p></div>
      <div><label htmlFor="pp" className="label">Mobile number</label><input id="pp" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="field" /></div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <button type="submit" disabled={saving} className="btn btn-primary">{saving ? <Spinner /> : "Save changes"}</button>
    </form>
  );
}

function AccountInner() {
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("section") || "overview";
  const section = SECTIONS.some((s) => s.id === requested) ? requested : "overview";
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const wishIds = useWishlistIds();

  useEffect(() => {
    let active = true;
    api<Profile>("/profile").then((p) => active && setProfile(p)).catch((e: Error) => active && setError(e.message));
    return () => { active = false; };
  }, []);

  const go = useCallback((id: string) => router.replace(`/account?section=${id}`, { scroll: false }), [router]);
  const wishlist = wishIds.size ? readWishlist() : [];
  const title = SECTIONS.find((s) => s.id === section)?.label ?? "Account";

  return (
    <div className="container-x py-10 sm:py-14">
      <p className="eyebrow">My account</p>
      <h1 className="display mt-2 text-5xl">{profile?.name ? `Hello, ${profile.name.split(" ")[0]}` : "Your account"}</h1>

      <div className="mt-10 grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label="Account sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 no-scrollbar lg:mx-0 lg:flex-col lg:px-0">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" aria-current={section === s.id ? "page" : undefined} onClick={() => go(s.id)} className={cn("flex shrink-0 items-center gap-3 rounded-full px-4 py-2.5 text-left text-sm font-medium transition-colors lg:rounded-xl", section === s.id ? "bg-ink text-white" : "text-ink-soft hover:bg-mist")}>
              <Icon name={s.icon} size={18} /> {s.label}
            </button>
          ))}
          <button type="button" onClick={async () => { await logout(); router.replace("/"); }} className="flex shrink-0 items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium text-danger hover:bg-coral-soft lg:mt-4 lg:rounded-xl">
            <Icon name="logout" size={18} /> Sign out
          </button>
        </nav>

        <section className="card min-h-[420px] p-5 sm:p-8" aria-label={title}>
          {error && <Alert className="mb-6">{error}</Alert>}

          {section === "overview" && (
            <Panel title="Overview" text="Everything about your DressSync account in one place.">
              {!profile ? <Skeleton className="h-32" /> : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl bg-mist p-5"><p className="text-xs text-muted">Name</p><p className="mt-1 font-medium">{profile.name}</p><p className="mt-3 text-xs text-muted">Email</p><p className="mt-1 font-medium break-all">{profile.email}</p></div>
                  <div className="grid grid-cols-2 gap-3">
                    <button type="button" onClick={() => go("orders")} className="rounded-2xl border border-line p-5 text-left hover:border-ink"><Icon name="package" className="text-violet" /><p className="mt-3 font-medium">Orders</p></button>
                    <button type="button" onClick={() => go("wishlist")} className="rounded-2xl border border-line p-5 text-left hover:border-ink"><Icon name="heart" className="text-coral" /><p className="mt-3 font-medium">{wishIds.size} saved</p></button>
                    <button type="button" onClick={() => go("addresses")} className="rounded-2xl border border-line p-5 text-left hover:border-ink"><Icon name="pin" className="text-violet" /><p className="mt-3 font-medium">Addresses</p></button>
                    <button type="button" onClick={() => go("security")} className="rounded-2xl border border-line p-5 text-left hover:border-ink"><Icon name="lock" className="text-violet" /><p className="mt-3 font-medium">Security</p></button>
                  </div>
                </div>
              )}
            </Panel>
          )}

          {section === "profile" && <Panel title="Personal information">{profile ? <ProfileForm profile={profile} onSaved={setProfile} /> : <Skeleton className="h-48" />}</Panel>}
          {section === "orders" && <Panel title="Your orders"><Orders /></Panel>}
          {section === "wishlist" && (
            <Panel title="Wishlist">
              {wishlist.length === 0 ? <EmptyState icon="heart" title="Nothing saved yet" text="Tap the heart on any product to keep it here." action={{ href: "/shop", label: "Explore" }} /> : (
                <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3">{wishlist.map((p) => <ProductCard key={p.product_id} product={p} />)}</div>
              )}
            </Panel>
          )}
          {section === "addresses" && <Panel title="Addresses" text="Where should we deliver your orders?"><AddressManager /></Panel>}
          {section === "payments" && (
            <Panel title="Payments">
              <div className="flex items-start gap-4 rounded-2xl bg-mist p-5 text-sm">
                <Icon name="shield" className="mt-0.5 text-violet" />
                <p className="text-ink-soft">DressSync does not store card or UPI details. You pay on a secure Razorpay window at checkout, and your payment status appears with each order.</p>
              </div>
            </Panel>
          )}
          {section === "security" && <Panel title="Login & security"><Security /></Panel>}
        </section>
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <SiteLayout>
      <RequireAuth roles={["customer"]}>
        <Suspense fallback={<div className="container-x py-16"><Skeleton className="h-96" /></div>}>
          <AccountInner />
        </Suspense>
      </RequireAuth>
    </SiteLayout>
  );
}
