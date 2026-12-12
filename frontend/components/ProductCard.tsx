"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icons";
import ProductImage from "@/components/ProductImage";
import { useWishlistIds } from "@/lib/hooks";
import { formatINR } from "@/lib/format";
import { productHref, type Product } from "@/lib/products";
import { addToCart, toggleWishlist } from "@/lib/store";
import { toast } from "@/lib/toast";

export default function ProductCard({
  product,
  priority = false,
  onAdded,
}: {
  product: Product;
  priority?: boolean;
  onAdded?: (message: string) => void;
}) {
  const router = useRouter();
  const saved = useWishlistIds().has(product.product_id);
  const soldOut = product.in_stock === false;
  const needsOptions = !!(product.available_sizes?.length || product.colors?.length);
  const href = productHref(product.product_id);

  function quickAdd() {
    if (needsOptions) {
      router.push(href);
      return;
    }
    addToCart(product);
    const message = `${product.name} added to your bag`;
    toast(message);
    onAdded?.(message);
  }

  return (
    <article className="group relative min-w-0">
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-mist">
        <Link href={href} className="block h-full" aria-label={product.name}>
          <ProductImage
            src={product.image_url}
            alt={product.name}
            priority={priority}
            className="transition-transform duration-700 ease-[var(--ease-out-soft)] group-hover:scale-[1.04]"
          />
        </Link>

        {soldOut && (
          <span className="badge absolute left-3 top-3 bg-ink text-white">Sold out</span>
        )}

        <button
          type="button"
          aria-pressed={saved}
          aria-label={`${saved ? "Remove from" : "Add to"} wishlist: ${product.name}`}
          onClick={() => toast(toggleWishlist(product) ? "Saved to your wishlist" : "Removed from your wishlist", "info")}
          className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-white/90 shadow-sm backdrop-blur transition-transform hover:scale-110"
        >
          <Icon name="heart" size={19} filled={saved} className={saved ? "text-coral" : "text-ink"} />
        </button>

        {!soldOut && (
          <button
            type="button"
            onClick={quickAdd}
            className="btn btn-primary btn-sm absolute inset-x-3 bottom-3 translate-y-2 opacity-0 shadow-[var(--shadow-pop)] transition-all duration-300 focus-visible:translate-y-0 focus-visible:opacity-100 group-hover:translate-y-0 group-hover:opacity-100 max-lg:translate-y-0 max-lg:opacity-100"
          >
            {needsOptions ? "Choose options" : "Add to bag"}
          </button>
        )}
      </div>

      <div className="mt-3 px-0.5">
        <p className="truncate text-xs text-muted">{product.brand || product.category}</p>
        <Link href={href} className="mt-0.5 line-clamp-2 min-h-[2.6em] text-[15px] font-medium leading-snug hover:text-violet">
          {product.name}
        </Link>
        <p className="mt-1.5 font-semibold">{formatINR(product.price)}</p>
      </div>
    </article>
  );
}

export function ProductCardSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="skeleton aspect-[3/4] rounded-2xl" />
      <div className="skeleton mt-3 h-3 w-1/3" />
      <div className="skeleton mt-2 h-4 w-4/5" />
      <div className="skeleton mt-2 h-4 w-1/4" />
    </div>
  );
}
