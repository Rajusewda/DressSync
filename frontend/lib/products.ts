import { api } from "@/lib/api";

export type Product = {
  product_id: string;
  sku: string;
  name: string;
  category: string;
  subcategory: string;
  description: string;
  brand: string | null;
  price: number;
  image_url: string | null;
  colors: string[];
  available_sizes: string[];
  material: string | null;
  occasions: string[];
  audience?: "women" | "men" | "kids" | "unisex" | null;
  stock_quantity?: number | null;
  in_stock?: boolean;
};

export type ProductPage = {
  items: Product[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
};

export type SortKey = "featured" | "newest" | "price_asc" | "price_desc" | "name";

export type ProductQuery = {
  search?: string;
  category?: string;
  audience?: string;
  brand?: string;
  min_price?: number;
  max_price?: number;
  in_stock?: boolean;
  sort?: SortKey;
  page?: number;
  page_size?: number;
};

export type Facets = {
  categories: { name: string; count: number }[];
  brands: { name: string; count: number }[];
  price_range: { min: number; max: number };
};

function toQuery(params: Record<string, unknown>) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "" && value !== false) query.set(key, String(value));
  });
  return query.toString();
}

export function fetchProducts(params: ProductQuery = {}, signal?: AbortSignal) {
  return api<ProductPage>(`/api/v1/products/?${toQuery(params)}`, { auth: false, signal });
}

export function fetchFacets(audience?: string, signal?: AbortSignal) {
  return api<Facets>(`/api/v1/products/facets?${toQuery({ audience })}`, { auth: false, signal });
}

export function fetchProduct(productId: string) {
  return api<Product>(`/api/v1/products/${encodeURIComponent(productId)}`, { auth: false });
}

export function fetchProductsByIds(ids: string[]) {
  return api<{ items: Product[]; missing: string[] }>("/api/v1/products/by-ids", {
    method: "POST",
    auth: false,
    body: { ids },
  });
}

export function productHref(productId: string) {
  return `/product/${encodeURIComponent(productId)}`;
}

export function isPurchasable(product: Pick<Product, "in_stock">) {
  return product.in_stock !== false;
}
