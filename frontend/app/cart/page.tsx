"use client";

import { useEffect } from "react";
import Link from "next/link";
import Icon from "@/components/Icons";
import ProductImage from "@/components/ProductImage";
import SiteLayout from "@/components/SiteLayout";
import { EmptyState, PageHeader } from "@/components/ui";
import { useCart, useSession } from "@/lib/hooks";
import { formatINR } from "@/lib/format";
import { productHref } from "@/lib/products";
import { MAX_QTY, refreshCartFromCatalog, removeCartItem, setCartQuantity } from "@/lib/store";

export default function CartPage() {
  const { items, count, subtotal } = useCart();
  const session = useSession();
  const hasUnavailable = items.some((i) => i.in_stock === false);

  useEffect(() => {
    void refreshCartFromCatalog(); // live prices & stock, drops delisted products
  }, []);

  return (
    <SiteLayout>
      <div className="container-x py-10 sm:py-14">
        <PageHeader eyebrow="Your bag" title={count ? `Bag (${count})` : "Your bag"} />

        {items.length === 0 ? (
          <div className="mt-10">
            <EmptyState icon="bag" title="Your bag is empty" text="Add something you love and it will wait for you here." action={{ href: "/shop", label: "Start shopping" }} />
          </div>
        ) : (
          <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
            <ul className="divide-y divide-line border-y border-line" aria-label="Items in your bag">
              {items.map((item) => (
                <li key={`${item.product_id}|${item.selectedSize}|${item.selectedColor}`} className="flex gap-4 py-6 sm:gap-6">
                  <Link href={productHref(item.product_id)} className="block aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-xl bg-mist sm:w-32">
                    <ProductImage src={item.image_url} alt={item.name} />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-muted">{item.brand || item.category}</p>
                        <Link href={productHref(item.product_id)} className="line-clamp-2 font-medium hover:text-violet">{item.name}</Link>
                        <p className="mt-1 text-sm text-muted">
                          {[item.selectedSize && `Size ${item.selectedSize}`, item.selectedColor].filter(Boolean).join(" · ") || "One size"}
                        </p>
                        {item.in_stock === false && <p role="alert" className="mt-1 text-sm font-medium text-danger">Sold out — remove to continue</p>}
                      </div>
                      <p className="shrink-0 font-semibold">{formatINR(Number(item.price) * item.quantity)}</p>
                    </div>
                    <div className="mt-auto flex items-center justify-between pt-4">
                      <div className="flex h-10 items-center rounded-full border border-line bg-white" role="group" aria-label={`Quantity for ${item.name}`}>
                        <button type="button" aria-label="Decrease quantity" className="grid h-10 w-10 place-items-center rounded-full hover:bg-mist disabled:opacity-40" disabled={item.quantity <= 1} onClick={() => setCartQuantity(item, item.quantity - 1)}>
                          <Icon name="minus" size={14} />
                        </button>
                        <span className="min-w-6 text-center text-sm font-medium">{item.quantity}</span>
                        <button type="button" aria-label="Increase quantity" className="grid h-10 w-10 place-items-center rounded-full hover:bg-mist disabled:opacity-40" disabled={item.quantity >= Math.min(MAX_QTY, item.stock_quantity ?? MAX_QTY)} onClick={() => setCartQuantity(item, item.quantity + 1)}>
                          <Icon name="plus" size={14} />
                        </button>
                      </div>
                      <button type="button" onClick={() => removeCartItem(item)} className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-danger">
                        <Icon name="trash" size={16} /> Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <aside className="card h-fit p-6 lg:sticky lg:top-28" aria-label="Order summary">
              <h2 className="display text-3xl">Summary</h2>
              <dl className="mt-6 space-y-3 text-sm">
                <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatINR(subtotal)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd className="text-success">Free</dd></div>
                <div className="flex justify-between border-t border-line pt-4 text-base font-semibold"><dt>Total</dt><dd>{formatINR(subtotal)}</dd></div>
              </dl>
              <Link
                href={session?.role === "customer" ? "/checkout" : "/login?next=%2Fcheckout"}
                aria-disabled={hasUnavailable}
                onClick={(e) => hasUnavailable && e.preventDefault()}
                className="btn btn-primary btn-block !min-h-14 mt-6 text-base"
              >
                {session?.role === "customer" ? "Checkout" : "Sign in to checkout"}
              </Link>
              {!session && <p className="mt-3 text-center text-xs text-muted">Your bag is saved and will be waiting after you sign in.</p>}
              <p className="mt-4 flex items-center justify-center gap-2 text-xs text-muted"><Icon name="lock" size={14} /> Secure payment by Razorpay</p>
            </aside>
          </div>
        )}
      </div>
    </SiteLayout>
  );
}
