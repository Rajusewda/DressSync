import { SERVER_API_BASE } from "@/lib/config";
import type { Product, ProductPage, ProductQuery } from "@/lib/products";

/** Server-side catalogue fetch for server components (cached for a minute). Never throws. */
export async function fetchProductsServer(params: ProductQuery): Promise<ProductPage | null> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "" && v !== false) qs.set(k, String(v));
  });
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/v1/products/?${qs}`, { next: { revalidate: 60 } });
    if (!response.ok) return null;
    const body = (await response.json()) as { data: ProductPage };
    return body.data;
  } catch {
    return null;
  }
}

export type { Product };
