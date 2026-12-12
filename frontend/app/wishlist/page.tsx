"use client";

import ProductCard from "@/components/ProductCard";
import SiteLayout from "@/components/SiteLayout";
import { EmptyState, PageHeader } from "@/components/ui";
import { useWishlistIds } from "@/lib/hooks";
import { readWishlist } from "@/lib/store";

export default function WishlistPage() {
  const ids = useWishlistIds(); // re-renders on any change
  const items = ids.size ? readWishlist() : [];

  return (
    <SiteLayout>
      <div className="container-x py-10 sm:py-14">
        <PageHeader eyebrow="Saved for later" title="Wishlist" text={items.length ? `${items.length} saved ${items.length === 1 ? "item" : "items"}` : undefined} />
        <div className="mt-10">
          {items.length === 0 ? (
            <EmptyState icon="heart" title="Nothing saved yet" text="Tap the heart on any product to keep it here." action={{ href: "/shop", label: "Explore the collection" }} />
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-3 xl:grid-cols-4">
              {items.map((product) => <ProductCard key={product.product_id} product={product} />)}
            </div>
          )}
        </div>
      </div>
    </SiteLayout>
  );
}
