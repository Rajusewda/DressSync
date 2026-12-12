"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icons";
import ProductImage from "@/components/ProductImage";
import RequireAuth from "@/components/RequireAuth";
import SiteLayout from "@/components/SiteLayout";
import {
  Alert,
  EmptyState,
  PageHeader,
  Skeleton,
  Spinner,
} from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { cn, formatINR } from "@/lib/format";
import { useCart } from "@/lib/hooks";
import { clearCart, refreshCartFromCatalog } from "@/lib/store";

type Address = {
  id: number;
  label: string;
  recipient_name: string;
  phone: string;
  address_line1: string;
  address_line2?: string | null;
  landmark?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  is_default: boolean;
};

type CreatedOrder = {
  order_id: number;
  order_number: string;
  amount: number;
  currency: string;
  razorpay_order_id: string;
  razorpay_key_id: string;
  customer: { name: string; email: string; phone?: string | null };
};

type RazorpaySuccess = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayInstance = {
  open: () => void;
  on: (
    event: string,
    cb: (r: { error?: { description?: string } }) => void,
  ) => void;
};
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const RAZORPAY_SRC = "https://checkout.razorpay.com/v1/checkout.js";

function loadRazorpay(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SRC}"]`,
    );
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve(true), { once: true });
    script.addEventListener("error", () => resolve(false), { once: true });
    if (!existing) {
      script.src = RAZORPAY_SRC;
      script.async = true;
      document.body.appendChild(script);
    }
  });
}

type Outcome = { kind: "paid" | "processing"; orderNumber: string } | null;

function CheckoutInner() {
  const { items, subtotal } = useCart();
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [addressId, setAddressId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [paying, setPaying] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const finished = useRef(false);

  const load = useCallback(() => {
    api<Address[]>("/api/addresses/")
      .then((list) => {
        setLoadError("");
        setAddresses(list);
        setAddressId(
          (current) =>
            current ??
            list.find((a) => a.is_default)?.id ??
            list[0]?.id ??
            null,
        );
      })
      .catch((e: Error) => setLoadError(e.message));
  }, []);

  useEffect(() => {
    load();
    void refreshCartFromCatalog();
  }, [load]);

  const unavailable = items.filter((i) => i.in_stock === false);
  const selected = addresses?.find((a) => a.id === addressId) ?? null;

  async function pay() {
    if (paying || !selected || !items.length || unavailable.length) return;
    setError("");
    setPaying(true);
    finished.current = false;

    try {
      const sdk = await loadRazorpay();
      if (!sdk || !window.Razorpay)
        throw new Error(
          "Could not load the secure payment window. Please check your connection and try again.",
        );

      const order = await api<CreatedOrder>("/api/orders/create", {
        method: "POST",
        body: {
          address_id: selected.id,
          items: items.map((i) => ({
            product_id: i.product_id,
            quantity: i.quantity,
            selected_size: i.selectedSize || null,
            selected_color: i.selectedColor || null,
          })),
        },
      });

      const rzp = new window.Razorpay({
        key: order.razorpay_key_id,
        amount: order.amount,
        currency: order.currency,
        name: "DressSync",
        description: `Order ${order.order_number}`,
        order_id: order.razorpay_order_id,
        prefill: {
          name: order.customer.name,
          email: order.customer.email,
          contact: order.customer.phone || undefined,
        },
        theme: { color: "#0F1020" },
        modal: {
          ondismiss: () => {
            if (finished.current) return;
            setPaying(false);
            setError(
              "Payment was not completed. Your bag is safe — you can try again whenever you are ready.",
            );
          },
        },
        handler: async (response: RazorpaySuccess) => {
          finished.current = true;
          try {
            await api("/api/orders/verify-payment", {
              method: "POST",
              body: {
                order_id: order.order_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            clearCart();
            setOutcome({ kind: "paid", orderNumber: order.order_number });
          } catch (e) {
            // 409 "being confirmed": money is received, the webhook finishes the order.
            if (
              e instanceof ApiError &&
              e.status === 409 &&
              /confirm/i.test(e.message)
            ) {
              clearCart();
              setOutcome({
                kind: "processing",
                orderNumber: order.order_number,
              });
            } else {
              setError(
                `${e instanceof Error ? e.message : "Verification failed."} If money was deducted, it will be confirmed automatically — check My Orders before paying again.`,
              );
            }
          } finally {
            setPaying(false);
          }
        },
      });

      rzp.on("payment.failed", (r) => {
        setError(
          r.error?.description ||
            "The payment failed. You have not been charged for a confirmed order — please try again.",
        );
        setPaying(false);
      });
      rzp.open();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Something went wrong. Please try again.",
      );
      setPaying(false);
    }
  }

  if (outcome) {
    return (
      <div className="container-x py-20">
        <div className="card mx-auto max-w-xl px-8 py-14 text-center">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#e8f7f0] text-success">
            <Icon name="check" size={32} />
          </span>
          <h1 className="display mt-6 text-4xl">
            {outcome.kind === "paid"
              ? "Thank you — order confirmed"
              : "Payment received"}
          </h1>
          <p className="mt-3 text-muted">
            {outcome.kind === "paid"
              ? "We’ve emailed your confirmation and will start preparing your order."
              : "Your payment is being confirmed by the bank. Your order will show as confirmed in My Orders shortly."}
          </p>
          <p className="mt-5 inline-block rounded-full bg-mist px-4 py-1.5 text-sm font-medium">
            Order {outcome.orderNumber}
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/account?section=orders" className="btn btn-primary">
              View my orders
            </Link>
            <Link href="/shop" className="btn btn-outline">
              Keep shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="container-x py-16">
        <EmptyState
          icon="bag"
          title="Your bag is empty"
          text="Add a few things before checking out."
          action={{ href: "/shop", label: "Browse the shop" }}
        />
      </div>
    );
  }

  return (
    <div className="container-x py-10 sm:py-14">
      <PageHeader eyebrow="Secure checkout" title="Checkout" />

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_400px]">
        <section aria-labelledby="addr-h">
          <div className="flex items-center justify-between">
            <h2 id="addr-h" className="text-lg font-semibold">
              1. Delivery address
            </h2>
            <Link
              href="/account?section=addresses"
              className="text-sm font-medium text-violet underline-offset-2 hover:underline"
            >
              Manage addresses
            </Link>
          </div>

          <div className="mt-4 space-y-3">
            {loadError ? (
              <Alert>
                {loadError}{" "}
                <button
                  type="button"
                  className="font-semibold underline"
                  onClick={load}
                >
                  Retry
                </button>
              </Alert>
            ) : !addresses ? (
              <>
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
              </>
            ) : addresses.length === 0 ? (
              <div className="card flex flex-col items-start gap-4 p-6">
                <p className="text-muted">
                  You haven’t saved a delivery address yet.
                </p>
                <Link
                  href="/account?section=addresses"
                  className="btn btn-primary btn-sm"
                >
                  <Icon name="plus" size={16} /> Add an address
                </Link>
              </div>
            ) : (
              addresses.map((a) => (
                <label
                  key={a.id}
                  className={cn(
                    "card flex cursor-pointer gap-4 p-5 transition-colors",
                    addressId === a.id
                      ? "!border-ink ring-1 ring-ink"
                      : "hover:border-ink/40",
                  )}
                >
                  <input
                    type="radio"
                    name="address"
                    checked={addressId === a.id}
                    onChange={() => setAddressId(a.id)}
                    className="mt-1 h-4 w-4 accent-[var(--color-ink)]"
                  />
                  <span className="min-w-0 text-sm leading-relaxed">
                    <span className="flex items-center gap-2">
                      <strong className="text-base">{a.recipient_name}</strong>
                      <span className="badge bg-mist text-muted">
                        {a.label}
                      </span>
                      {a.is_default && (
                        <span className="badge bg-violet-soft text-violet">
                          Default
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-ink-soft">
                      {[a.address_line1, a.address_line2, a.landmark]
                        .filter(Boolean)
                        .join(", ")}
                      <br />
                      {a.city}, {a.state} {a.postal_code}, {a.country}
                    </span>
                    <span className="mt-1 block text-muted">
                      Phone: {a.phone}
                    </span>
                  </span>
                </label>
              ))
            )}
          </div>

          <h2 className="mt-10 text-lg font-semibold">2. Payment</h2>
          <div className="card mt-4 flex items-start gap-4 p-5 text-sm">
            <Icon name="card" className="mt-0.5 text-violet" />
            <p className="text-ink-soft">
              You’ll pay on a secure Razorpay window with UPI, cards, net
              banking or wallets. We never see or store your card details.
            </p>
          </div>
        </section>

        <aside
          className="card h-fit p-6 lg:sticky lg:top-28"
          aria-label="Order summary"
        >
          <h2 className="display text-3xl">Order summary</h2>
          <ul className="mt-5 max-h-72 space-y-4 overflow-y-auto pr-1">
            {items.map((i) => (
              <li
                key={`${i.product_id}|${i.selectedSize}|${i.selectedColor}`}
                className="flex gap-3"
              >
                <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-mist">
                  <ProductImage src={i.image_url} alt={i.name} />
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="line-clamp-1 font-medium">{i.name}</p>
                  <p className="text-xs text-muted">
                    {[i.selectedSize, i.selectedColor]
                      .filter(Boolean)
                      .join(" · ")}{" "}
                    × {i.quantity}
                  </p>
                </div>
                <p className="text-sm font-medium">
                  {formatINR(Number(i.price) * i.quantity)}
                </p>
              </li>
            ))}
          </ul>
          <dl className="mt-6 space-y-3 border-t border-line pt-5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd>{formatINR(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Delivery</dt>
              <dd className="text-success">Free</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-4 text-base font-semibold">
              <dt>Total</dt>
              <dd>{formatINR(subtotal)}</dd>
            </div>
          </dl>

          {unavailable.length > 0 && (
            <Alert className="mt-4">
              Remove sold-out items from your bag to continue.
            </Alert>
          )}
          {error && <Alert className="mt-4">{error}</Alert>}

          <button
            type="button"
            onClick={pay}
            disabled={paying || !selected || unavailable.length > 0}
            className="btn btn-primary btn-block !min-h-14 mt-5 text-base"
          >
            {paying ? (
              <>
                <Spinner /> Processing…
              </>
            ) : (
              `Pay ${formatINR(subtotal)}`
            )}
          </button>
          {!selected && addresses && addresses.length > 0 && (
            <p className="mt-2 text-center text-xs text-muted">
              Select a delivery address to continue.
            </p>
          )}
          <p className="mt-4 flex items-center justify-center gap-2 text-xs text-muted">
            <Icon name="lock" size={14} /> 256-bit encrypted · Powered by
            Razorpay
          </p>
        </aside>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <SiteLayout>
      <RequireAuth roles={["customer"]}>
        <CheckoutInner />
      </RequireAuth>
    </SiteLayout>
  );
}
