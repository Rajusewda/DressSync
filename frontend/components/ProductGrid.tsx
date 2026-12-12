"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Icon from "@/components/Icons";
import ProductCard, { ProductCardSkeleton } from "@/components/ProductCard";
import { ErrorState } from "@/components/ui";
import { isNetworkError } from "@/lib/api";
import { cn } from "@/lib/format";
import {
  fetchFacets,
  fetchProducts,
  type Facets,
  type ProductPage,
  type ProductQuery,
  type SortKey,
} from "@/lib/products";

const PAGE_SIZE = 24;

const SORTS: { value: SortKey; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "name", label: "Name A–Z" },
];

type Props = {
  /** women | men | kids – fixed by the collection page */
  audience?: string;
  /** Free-text query supplied by the page (e.g. /shop?search=) */
  search?: string;
  /** Hard price ceiling for curated pages such as Deals */
  maxPriceCap?: number;
  defaultSort?: SortKey;
};

export default function ProductGrid({ audience, search = "", maxPriceCap, defaultSort = "featured" }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const category = params.get("category") || "";
  const brand = params.get("brand") || "";
  const minPrice = params.get("min") || "";
  const maxPrice = params.get("max") || "";
  const inStock = params.get("stock") === "1";
  const sort = (params.get("sort") as SortKey) || defaultSort;
  const page = Math.max(1, Number(params.get("page")) || 1);

  const query: ProductQuery = useMemo(
    () => ({
      search: search || undefined,
      audience,
      category: category || undefined,
      brand: brand || undefined,
      min_price: minPrice ? Number(minPrice) : undefined,
      max_price: maxPrice ? Number(maxPrice) : maxPriceCap,
      in_stock: inStock || undefined,
      sort,
      page,
      page_size: PAGE_SIZE,
    }),
    [search, audience, category, brand, minPrice, maxPrice, maxPriceCap, inStock, sort, page],
  );
  const requestKey = JSON.stringify(query);

  const [result, setResult] = useState<{ key: string; data?: ProductPage; error?: { message: string; network: boolean } } | null>(null);
  const [facets, setFacets] = useState<Facets | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [facetsFailed, setFacetsFailed] = useState(false);
  const [facetsRetry, setFacetsRetry] = useState(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchProducts(query, controller.signal)
      .then((data) => setResult({ key: requestKey, data }))
      .catch((error: Error) => {
        if (error.name !== "AbortError") setResult({ key: requestKey, error: { message: error.message, network: isNetworkError(error) } });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, retry]);

  useEffect(() => {
    const controller = new AbortController();
    fetchFacets(audience, controller.signal)
      .then((f) => { setFacets(f); setFacetsFailed(false); })
      .catch((e: Error) => { if (e.name !== "AbortError") setFacetsFailed(true); });
    return () => controller.abort();
  }, [audience, facetsRetry]);

  const loading = !result || result.key !== requestKey;
  const data = result?.key === requestKey ? result.data : undefined;
  const error = result?.key === requestKey ? result.error : undefined;

  const update = useCallback(
    (changes: Record<string, string | null>, resetPage = true) => {
      const next = new URLSearchParams(params.toString());
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (resetPage) next.delete("page");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const activeCount = [category, brand, minPrice, maxPrice, inStock ? "1" : ""].filter(Boolean).length;

  function clearAll() {
    const next = new URLSearchParams();
    if (search) next.set("search", search);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const panel = (
    <FilterPanel
      key={`${minPrice}|${maxPrice}`}
      facets={facets}
      facetsFailed={facetsFailed}
      onRetryFacets={() => { setFacetsFailed(false); setFacetsRetry((n) => n + 1); }}
      category={category}
      brand={brand}
      minPrice={minPrice}
      maxPrice={maxPrice}
      inStock={inStock}
      onChange={update}
    />
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-28 max-h-[calc(100dvh-8rem)] overflow-y-auto pr-2 no-scrollbar">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Filters</h2>
            {activeCount > 0 && (
              <button type="button" onClick={clearAll} className="text-xs font-medium text-violet underline-offset-2 hover:underline">
                Clear all
              </button>
            )}
          </div>
          {panel}
        </div>
      </aside>

      <section aria-label="Products" className="min-w-0">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted" aria-live="polite">
            {loading ? "Loading…" : data ? `${data.total.toLocaleString("en-IN")} ${data.total === 1 ? "product" : "products"}` : ""}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" className="chip lg:hidden" onClick={() => setFiltersOpen(true)}>
              <Icon name="filter" size={16} /> Filters{activeCount > 0 ? ` (${activeCount})` : ""}
            </button>
            <label className="flex items-center gap-2 text-sm">
              <span className="sr-only sm:not-sr-only text-muted">Sort</span>
              <select
                value={sort}
                onChange={(e) => update({ sort: e.target.value === defaultSort ? null : e.target.value })}
                className="field !min-h-10 !w-auto cursor-pointer !rounded-full !pr-8 text-sm"
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {activeCount > 0 && (
          <div className="mb-5 flex flex-wrap gap-2">
            {category && <Active label={category} onRemove={() => update({ category: null })} />}
            {brand && <Active label={brand} onRemove={() => update({ brand: null })} />}
            {(minPrice || maxPrice) && (
              <Active label={`₹${minPrice || 0} – ${maxPrice ? `₹${maxPrice}` : "any"}`} onRemove={() => update({ min: null, max: null })} />
            )}
            {inStock && <Active label="In stock" onRemove={() => update({ stock: null })} />}
          </div>
        )}

        {error ? (
          <ErrorState
            message={error.message}
            network={error.network}
            onRetry={() => { setResult(null); setRetry((n) => n + 1); }}
          />
        ) : loading ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => <ProductCardSkeleton key={i} />)}
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="card px-6 py-16 text-center">
            <h2 className="display text-3xl">Nothing matches yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-muted">Try removing a filter or searching for something broader.</p>
            <button type="button" className="btn btn-outline mt-6" onClick={clearAll}>Clear filters</button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 xl:grid-cols-4">
              {data?.items.map((product, i) => (
                <ProductCard key={product.product_id} product={product} priority={i < 4} />
              ))}
            </div>
            {data && data.total_pages > 1 && (
              <nav aria-label="Pagination" className="mt-14 flex items-center justify-center gap-3">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={page <= 1}
                  onClick={() => { update({ page: page > 2 ? String(page - 1) : null }, false); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                >
                  <Icon name="chevronLeft" size={16} /> Previous
                </button>
                <span className="text-sm text-muted">Page {data.page} of {data.total_pages}</span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={page >= data.total_pages}
                  onClick={() => { update({ page: String(page + 1) }, false); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                >
                  Next <Icon name="chevronRight" size={16} />
                </button>
              </nav>
            )}
          </>
        )}
      </section>

      {filtersOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <button type="button" aria-label="Close filters" className="absolute inset-0 bg-ink/50" onClick={() => setFiltersOpen(false)} />
          <div className="animate-pop absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-3xl bg-white">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-semibold">Filters</h2>
              <button type="button" aria-label="Close" className="btn btn-ghost !min-h-9 !w-9 !px-0" onClick={() => setFiltersOpen(false)}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-4">{panel}</div>
            <div className="grid grid-cols-2 gap-3 border-t border-line p-4">
              <button type="button" className="btn btn-outline" onClick={() => { clearAll(); setFiltersOpen(false); }}>Clear</button>
              <button type="button" className="btn btn-primary" onClick={() => setFiltersOpen(false)}>
                Show {data ? data.total : ""} results
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function Active({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button type="button" onClick={onRemove} className="chip !min-h-8 bg-mist" aria-label={`Remove filter ${label}`}>
      {label} <Icon name="close" size={14} />
    </button>
  );
}

function FilterPanel({
  facets,
  facetsFailed,
  onRetryFacets,
  category,
  brand,
  minPrice,
  maxPrice,
  inStock,
  onChange,
}: {
  facets: Facets | null;
  facetsFailed: boolean;
  onRetryFacets: () => void;
  category: string;
  brand: string;
  minPrice: string;
  maxPrice: string;
  inStock: boolean;
  onChange: (changes: Record<string, string | null>) => void;
}) {
  const [min, setMin] = useState(minPrice);
  const [max, setMax] = useState(maxPrice);
  const invalid = min !== "" && max !== "" && Number(min) > Number(max);

  function applyPrice() {
    if (invalid) return;
    onChange({ min: min || null, max: max || null });
  }

  return (
    <div className="divide-y divide-line">
      <FilterGroup title="Category" defaultOpen>
        <div className="flex max-h-60 flex-wrap gap-2 overflow-y-auto no-scrollbar">
          {!facets && !facetsFailed && Array.from({ length: 5 }, (_, i) => <div key={i} className="skeleton h-9 w-20 !rounded-full" />)}
          {facetsFailed && (
            <p role="alert" className="text-sm text-muted">
              Categories couldn’t be loaded.{" "}
              <button type="button" onClick={onRetryFacets} className="font-semibold text-violet underline underline-offset-2">Retry</button>
            </p>
          )}
          {facets && facets.categories.length === 0 && <p className="text-sm text-muted">No categories yet.</p>}
          {facets?.categories.map((c) => (
            <button
              key={c.name}
              type="button"
              className={cn("chip")}
              aria-pressed={category.toLowerCase() === c.name.toLowerCase()}
              onClick={() => onChange({ category: category.toLowerCase() === c.name.toLowerCase() ? null : c.name })}
            >
              {c.name} <span className="text-[11px] opacity-60">{c.count}</span>
            </button>
          ))}
        </div>
      </FilterGroup>

      <FilterGroup title="Price (₹)" defaultOpen>
        <div className="grid grid-cols-2 gap-2">
          <input
            aria-label="Minimum price"
            inputMode="numeric"
            type="number"
            min={0}
            placeholder={facets ? String(Math.floor(facets.price_range.min)) : "Min"}
            value={min}
            onChange={(e) => setMin(e.target.value)}
            onBlur={applyPrice}
            onKeyDown={(e) => e.key === "Enter" && applyPrice()}
            className="field !min-h-10"
            aria-invalid={invalid}
          />
          <input
            aria-label="Maximum price"
            inputMode="numeric"
            type="number"
            min={0}
            placeholder={facets ? String(Math.ceil(facets.price_range.max)) : "Max"}
            value={max}
            onChange={(e) => setMax(e.target.value)}
            onBlur={applyPrice}
            onKeyDown={(e) => e.key === "Enter" && applyPrice()}
            className="field !min-h-10"
            aria-invalid={invalid}
          />
        </div>
        {invalid && <p role="alert" className="mt-2 text-xs text-danger">Minimum must not exceed maximum.</p>}
      </FilterGroup>

      {!!facets?.brands.length && (
        <FilterGroup title="Brand">
          <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto no-scrollbar">
            {facets.brands.map((b) => (
              <button
                key={b.name}
                type="button"
                className="chip"
                aria-pressed={brand.toLowerCase() === b.name.toLowerCase()}
                onClick={() => onChange({ brand: brand.toLowerCase() === b.name.toLowerCase() ? null : b.name })}
              >
                {b.name}
              </button>
            ))}
          </div>
        </FilterGroup>
      )}

      <FilterGroup title="Availability" defaultOpen>
        <label className="flex cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" checked={inStock} onChange={(e) => onChange({ stock: e.target.checked ? "1" : null })} className="h-4 w-4 accent-[var(--color-violet)]" />
          In stock only
        </label>
      </FilterGroup>
    </div>
  );
}

function FilterGroup({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group py-4">
      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <Icon name="chevronDown" size={16} className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
