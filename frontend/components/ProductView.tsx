"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icons";
import ProductCard from "@/components/ProductCard";
import ProductImage from "@/components/ProductImage";
import { useWishlistIds } from "@/lib/hooks";
import { cn, formatINR } from "@/lib/format";
import { fetchProducts, type Product } from "@/lib/products";
import { addToCart, MAX_QTY, toggleWishlist } from "@/lib/store";
import { toast } from "@/lib/toast";

export default function ProductView({ product }: { product: Product }) {
  const [size, setSize] = useState("");
  const [color, setColor] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const saved = useWishlistIds().has(product.product_id);

  const soldOut = product.in_stock === false;
  const lowStock = typeof product.stock_quantity === "number" && product.stock_quantity > 0 && product.stock_quantity <= 5;
  const maxQty = typeof product.stock_quantity === "number" ? Math.max(1, Math.min(MAX_QTY, product.stock_quantity)) : MAX_QTY;

  useEffect(() => {
    let active = true;
    fetchProducts({ category: product.category, page_size: 5 })
      .then((page) => active && setRelated(page.items.filter((p) => p.product_id !== product.product_id).slice(0, 4)))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [product.category, product.product_id]);

  function add() {
    if (product.available_sizes?.length && !size) return setNotice({ tone: "error", text: "Please select a size." });
    if (product.colors?.length && !color) return setNotice({ tone: "error", text: "Please select a colour." });
    addToCart(product, size, color, quantity);
    toast(`${product.name} added to your bag`);
    setNotice({ tone: "success", text: "Added to your bag." });
  }

  return (
    <>
      <div className="container-x py-6 pb-28 sm:py-10 lg:pb-10">
        <nav aria-label="Breadcrumb" className="mb-6 text-xs text-muted">
          <Link href="/" className="hover:text-ink">Home</Link> / <Link href="/shop" className="hover:text-ink">Shop</Link> /{" "}
          <Link href={`/shop?category=${encodeURIComponent(product.category)}`} className="hover:text-ink">{product.category}</Link>
        </nav>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-14">
          <div className="relative aspect-[4/5] overflow-hidden rounded-3xl bg-mist lg:sticky lg:top-28 lg:self-start">
            <ProductImage src={product.image_url} alt={product.name} fit="cover" priority />
            {soldOut && <span className="badge absolute left-4 top-4 bg-ink text-white">Sold out</span>}
          </div>

          <section className="lg:py-4">
            <p className="eyebrow">{product.brand || product.category}</p>
            <h1 className="display mt-3 text-4xl sm:text-5xl">{product.name}</h1>
            <p className="mt-5 text-2xl font-semibold">{formatINR(product.price)}</p>
            <p className="mt-1 text-xs text-muted">Inclusive of all taxes · Free delivery</p>

            <p className="mt-6 leading-relaxed text-ink-soft">{product.description}</p>

            {!!product.available_sizes?.length && (
              <fieldset className="mt-8">
                <legend className="mb-3 flex w-full items-center justify-between text-sm font-semibold">
                  <span>Size {size && <span className="font-normal text-muted">· {size}</span>}</span>
                </legend>
                <div className="flex flex-wrap gap-2">
                  {product.available_sizes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={size === s}
                      onClick={() => { setSize(s); setNotice(null); }}
                      className={cn("grid h-12 min-w-12 place-items-center rounded-xl border px-3 text-sm font-medium transition-colors", size === s ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink")}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {!!product.colors?.length && (
              <fieldset className="mt-6">
                <legend className="mb-3 text-sm font-semibold">Colour {color && <span className="font-normal text-muted">· {color}</span>}</legend>
                <div className="flex flex-wrap gap-2">
                  {product.colors.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={color === c}
                      onClick={() => { setColor(c); setNotice(null); }}
                      className={cn("chip !min-h-11", color === c && "!border-ink !bg-ink !text-white")}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="mt-8 flex items-center gap-4">
              <div className="flex h-12 items-center rounded-full border border-line bg-white" role="group" aria-label="Quantity">
                <button type="button" aria-label="Decrease quantity" className="grid h-12 w-12 place-items-center rounded-full hover:bg-mist disabled:opacity-40" disabled={quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
                  <Icon name="minus" size={16} />
                </button>
                <span className="min-w-8 text-center font-medium" aria-live="polite">{quantity}</span>
                <button type="button" aria-label="Increase quantity" className="grid h-12 w-12 place-items-center rounded-full hover:bg-mist disabled:opacity-40" disabled={quantity >= maxQty} onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}>
                  <Icon name="plus" size={16} />
                </button>
              </div>
              {lowStock && <p className="text-sm font-medium text-coral">Only {product.stock_quantity} left</p>}
            </div>

            {notice && (
              <p role={notice.tone === "error" ? "alert" : "status"} className={cn("mt-4 text-sm font-medium", notice.tone === "error" ? "text-danger" : "text-success")}>
                {notice.text}{" "}
                {notice.tone === "success" && <Link href="/cart" className="underline underline-offset-2">View bag</Link>}
              </p>
            )}

            <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]">
              <button type="button" onClick={add} disabled={soldOut} className="btn btn-primary !min-h-14 text-base">
                {soldOut ? "Sold out" : "Add to bag"}
              </button>
              <button
                type="button"
                aria-pressed={saved}
                onClick={() => toast(toggleWishlist(product) ? "Saved to your wishlist" : "Removed from your wishlist", "info")}
                className="btn btn-outline !min-h-14 gap-2 sm:!px-6"
              >
                <Icon name="heart" filled={saved} className={saved ? "text-coral" : undefined} />
                {saved ? "Saved" : "Wishlist"}
              </button>
            </div>

            <ul className="mt-8 grid gap-3 rounded-2xl bg-mist p-5 text-sm sm:grid-cols-3">
              <li className="flex items-center gap-2.5"><Icon name="truck" className="text-violet" /> Free delivery</li>
              <li className="flex items-center gap-2.5"><Icon name="shield" className="text-violet" /> Secure payment</li>
              <li className="flex items-center gap-2.5"><Icon name="sparkle" className="text-violet" /> AI-curated</li>
            </ul>

            <div className="mt-8 divide-y divide-line border-y border-line text-sm">
              <Detail title="Details" defaultOpen>
                <dl className="grid grid-cols-[110px_1fr] gap-y-2">
                  <dt className="text-muted">Category</dt><dd>{product.category}</dd>
                  {product.material && (<><dt className="text-muted">Material</dt><dd>{product.material}</dd></>)}
                  {!!product.occasions?.length && (<><dt className="text-muted">Occasions</dt><dd className="capitalize">{product.occasions.join(", ")}</dd></>)}
                  <dt className="text-muted">SKU</dt><dd>{product.sku}</dd>
                </dl>
              </Detail>
              <Detail title="Delivery & payment">
                <p className="text-ink-soft">Orders are delivered to your saved address. Pay securely online with cards, UPI, net banking and wallets through Razorpay.</p>
              </Detail>
            </div>
          </section>
        </div>
      </div>

      {/* Mobile buy bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-line bg-white/95 px-4 py-3 backdrop-blur lg:hidden" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted">{product.name}</p>
          <p className="font-semibold">{formatINR(product.price)}</p>
        </div>
        <button type="button" onClick={add} disabled={soldOut} className="btn btn-primary ml-auto !min-h-12 flex-1 sm:flex-none sm:px-10">{soldOut ? "Sold out" : "Add to bag"}</button>
      </div>

      {related.length > 0 && (
        <section className="container-x mt-10 sm:mt-16" aria-labelledby="related">
          <h2 id="related" className="display text-3xl sm:text-4xl">You may also like</h2>
          <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-4">
            {related.map((p) => <ProductCard key={p.product_id} product={p} />)}
          </div>
        </section>
      )}
    </>
  );
}

function Detail({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group py-4">
      <summary className="flex cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <Icon name="chevronDown" size={18} className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
