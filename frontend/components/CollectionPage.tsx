import { Suspense } from "react";
import Link from "next/link";
import ProductGrid from "@/components/ProductGrid";
import SiteLayout from "@/components/SiteLayout";
import { ProductCardSkeleton } from "@/components/ProductCard";
import type { SortKey } from "@/lib/products";

export default function CollectionPage({
  eyebrow = "DressSync collection",
  title,
  subtitle,
  audience,
  search,
  maxPriceCap,
  defaultSort,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  audience?: string;
  search?: string;
  maxPriceCap?: number;
  defaultSort?: SortKey;
}) {
  return (
    <SiteLayout>
      <section className="border-b border-line bg-gradient-to-b from-violet-soft/60 to-paper">
        <div className="container-x py-10 sm:py-14">
          <nav aria-label="Breadcrumb" className="text-xs text-muted">
            <Link href="/" className="hover:text-ink">Home</Link> <span aria-hidden="true">/</span> <span className="text-ink">{title}</span>
          </nav>
          <p className="eyebrow mt-5">{eyebrow}</p>
          <h1 className="display mt-2 text-5xl sm:text-6xl">{title}</h1>
          {subtitle && <p className="mt-3 max-w-xl text-muted">{subtitle}</p>}
        </div>
      </section>
      <div className="container-x py-8 sm:py-10">
        <Suspense
          fallback={
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}
            </div>
          }
        >
          <ProductGrid audience={audience} search={search} maxPriceCap={maxPriceCap} defaultSort={defaultSort} />
        </Suspense>
      </div>
    </SiteLayout>
  );
}
