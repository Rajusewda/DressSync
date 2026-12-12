"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icons";
import ProductImage from "@/components/ProductImage";
import SellerShell from "@/components/SellerShell";
import { Alert, EmptyState, ErrorState, PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/format";
import type { Product } from "@/lib/products";

type SellerProduct = Product & { is_active: boolean };
type Page = { items: SellerProduct[]; total: number; page: number; total_pages: number };

function List() {
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => { setTerm(query.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({ page: String(page), page_size: "20" });
    if (term) qs.set("search", term);
    api<Page>(`/api/seller/products?${qs}`)
      .then((d) => { if (active) { setData(d); setError(""); } })
      .catch((e: Error) => active && setError(e.message));
    return () => { active = false; };
  }, [term, page, reload]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  async function toggle(p: SellerProduct) {
    setBusy(p.product_id);
    try {
      await api(`/api/seller/products/${encodeURIComponent(p.product_id)}`, {
        method: "PUT",
        body: {
          name: p.name, description: p.description, category: p.category, subcategory: p.subcategory, brand: p.brand,
          price: p.price, image_url: p.image_url, colors: p.colors, available_sizes: p.available_sizes, material: p.material,
          occasions: p.occasions, audience: p.audience ?? null, stock_quantity: p.stock_quantity ?? null, is_active: !p.is_active,
        },
      });
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(null);
    }
  }

  async function remove(p: SellerProduct) {
    if (!window.confirm(`Remove “${p.name}” from the store? It will be hidden from customers.`)) return;
    setBusy(p.product_id);
    try {
      await api(`/api/seller/products/${encodeURIComponent(p.product_id)}`, { method: "DELETE" });
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader eyebrow="Catalogue" title="Products">
        <Link href="/seller/products/new" className="btn btn-primary"><Icon name="plus" size={16} /> Add product</Link>
      </PageHeader>

      <div className="relative mt-8 max-w-md">
        <Icon name="search" size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or SKU" aria-label="Search products" className="field pl-10" />
      </div>

      {error && data && <Alert className="mt-6">{error}</Alert>}

      <div className="mt-6">
        {error && !data ? (
          <ErrorState compact message={error} network={/unable to reach/i.test(error)} onRetry={() => { setError(""); refresh(); }} />
        ) : !data ? (
          <div className="space-y-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-20" />)}</div>
        ) : data.items.length === 0 ? (
          <EmptyState icon="package" title={term ? "No matching products" : "No products yet"} text={term ? "Try a different search." : "Add your first product to start selling."} action={term ? undefined : { href: "/seller/products/new", label: "Add product" }} />
        ) : (
          <>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
              {data.items.map((p) => (
                <li key={p.product_id} className="flex flex-wrap items-center gap-4 p-4">
                  <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-mist"><ProductImage src={p.image_url} alt={p.name} /></div>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-xs text-muted">{p.category} · SKU {p.sku}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <StatusBadge status={p.is_active ? "approved" : "inactive"} />
                      <span className="text-xs text-muted">
                        {p.stock_quantity == null ? "Stock not tracked" : p.stock_quantity === 0 ? "Out of stock" : `${p.stock_quantity} in stock`}
                      </span>
                    </div>
                  </div>
                  <p className="font-semibold">{formatINR(p.price)}</p>
                  <div className="flex items-center gap-1">
                    <Link href={`/seller/products/${encodeURIComponent(p.product_id)}`} className="btn btn-ghost btn-sm" aria-label={`Edit ${p.name}`}><Icon name="edit" size={16} /> Edit</Link>
                    <button type="button" disabled={busy === p.product_id} onClick={() => toggle(p)} className="btn btn-ghost btn-sm">{p.is_active ? "Hide" : "Publish"}</button>
                    <button type="button" disabled={busy === p.product_id} onClick={() => remove(p)} aria-label={`Remove ${p.name}`} className="btn btn-ghost btn-sm text-danger"><Icon name="trash" size={16} /></button>
                  </div>
                </li>
              ))}
            </ul>
            {data.total_pages > 1 && (
              <div className="mt-6 flex items-center justify-center gap-3">
                <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>Previous</button>
                <span className="text-sm text-muted">Page {data.page} of {data.total_pages}</span>
                <button type="button" className="btn btn-outline btn-sm" disabled={page >= data.total_pages} onClick={() => setPage((n) => n + 1)}>Next</button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

export default function SellerProductsPage() {
  return <SellerShell><List /></SellerShell>;
}
