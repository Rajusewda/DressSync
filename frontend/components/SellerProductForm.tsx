"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ProductImage from "@/components/ProductImage";
import { Alert, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import type { Product } from "@/lib/products";

type Existing = Product & { is_active: boolean };

const AUDIENCES = [
  { value: "", label: "Detect automatically" },
  { value: "women", label: "Women" },
  { value: "men", label: "Men" },
  { value: "kids", label: "Kids" },
  { value: "unisex", label: "Unisex" },
];

const list = (value: string) => value.split(",").map((v) => v.trim()).filter(Boolean);

export default function SellerProductForm({ product }: { product?: Existing }) {
  const router = useRouter();
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [subcategory, setSubcategory] = useState(product && product.subcategory !== product.category ? product.subcategory : "");
  const [brand, setBrand] = useState(product?.brand ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? "");
  const [colors, setColors] = useState(product?.colors?.join(", ") ?? "");
  const [sizes, setSizes] = useState(product?.available_sizes?.join(", ") ?? "");
  const [material, setMaterial] = useState(product?.material ?? "");
  const [occasions, setOccasions] = useState(product?.occasions?.join(", ") ?? "");
  const [audience, setAudience] = useState(product?.audience ?? "");
  const [stock, setStock] = useState(product?.stock_quantity != null ? String(product.stock_quantity) : "");
  const [active, setActive] = useState(product?.is_active ?? true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const body = {
      name: name.trim(),
      description: description.trim(),
      category: category.trim(),
      subcategory: subcategory.trim() || null,
      brand: brand.trim() || null,
      price: Number(price),
      image_url: imageUrl.trim() || null,
      colors: list(colors),
      available_sizes: list(sizes),
      material: material.trim() || null,
      occasions: list(occasions),
      audience: audience || null,
      stock_quantity: stock.trim() === "" ? null : Number(stock),
      is_active: active,
    };
    setSaving(true);
    try {
      if (product) await api(`/api/seller/products/${encodeURIComponent(product.product_id)}`, { method: "PUT", body });
      else await api("/api/seller/products", { method: "POST", body });
      router.push("/seller/products");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the product.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="card space-y-5 p-6 sm:p-8">
        <div>
          <label htmlFor="p-name" className="label">Product name *</label>
          <input id="p-name" required minLength={2} maxLength={255} value={name} onChange={(e) => setName(e.target.value)} className="field" />
        </div>
        <div>
          <label htmlFor="p-desc" className="label">Description *</label>
          <textarea id="p-desc" required minLength={10} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} className="field" />
          <p className="mt-1 text-xs text-muted">The AI stylist uses this text to understand your product — mention fit, fabric and occasion.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="p-cat" className="label">Category *</label>
            <input id="p-cat" required maxLength={100} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Shirts" className="field" />
          </div>
          <div>
            <label htmlFor="p-sub" className="label">Subcategory</label>
            <input id="p-sub" maxLength={100} value={subcategory} onChange={(e) => setSubcategory(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="p-brand" className="label">Brand</label>
            <input id="p-brand" maxLength={100} value={brand} onChange={(e) => setBrand(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="p-aud" className="label">Collection</label>
            <select id="p-aud" value={audience} onChange={(e) => setAudience(e.target.value as typeof audience)} className="field">
              {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="p-price" className="label">Price (₹) *</label>
            <input id="p-price" type="number" required min={1} step="0.01" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="p-stock" className="label">Stock quantity</label>
            <input id="p-stock" type="number" min={0} step={1} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Leave empty to not track" className="field" />
          </div>
          <div>
            <label htmlFor="p-colors" className="label">Colours</label>
            <input id="p-colors" value={colors} onChange={(e) => setColors(e.target.value)} placeholder="Black, Navy, Olive" className="field" />
          </div>
          <div>
            <label htmlFor="p-sizes" className="label">Sizes</label>
            <input id="p-sizes" value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="S, M, L, XL" className="field" />
          </div>
          <div>
            <label htmlFor="p-mat" className="label">Material</label>
            <input id="p-mat" maxLength={100} value={material} onChange={(e) => setMaterial(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="p-occ" className="label">Occasions</label>
            <input id="p-occ" value={occasions} onChange={(e) => setOccasions(e.target.value)} placeholder="casual, office, wedding" className="field" />
          </div>
        </div>
      </div>

      <aside className="space-y-5 lg:sticky lg:top-40 lg:self-start">
        <div className="card p-5">
          <label htmlFor="p-img" className="label">Image URL</label>
          <input id="p-img" type="url" maxLength={2000} value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" className="field" />
          <div className="mt-4 aspect-[3/4] overflow-hidden rounded-xl bg-mist">
            <ProductImage key={imageUrl} src={imageUrl || null} alt="Product preview" />
          </div>
          <p className="mt-2 text-xs text-muted">Use a public https link to a portrait photo.</p>
        </div>
        <label className="card flex cursor-pointer items-center justify-between gap-4 p-5">
          <span><span className="block font-medium">Visible in store</span><span className="text-xs text-muted">Hidden products are not shown to customers.</span></span>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5 accent-[var(--color-violet)]" />
        </label>
        {error && <Alert>{error}</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Link href="/seller/products" className="btn btn-outline">Cancel</Link>
          <button type="submit" disabled={saving} className="btn btn-primary">{saving ? <Spinner /> : product ? "Save changes" : "Publish"}</button>
        </div>
      </aside>
    </form>
  );
}
