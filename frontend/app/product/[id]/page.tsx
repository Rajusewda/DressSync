import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProductView from "@/components/ProductView";
import SiteLayout from "@/components/SiteLayout";
import { BRAND, SERVER_API_BASE, SITE_URL } from "@/lib/config";
import type { Product } from "@/lib/products";

async function loadProduct(id: string): Promise<Product | null> {
  const response = await fetch(`${SERVER_API_BASE}/api/v1/products/${encodeURIComponent(id)}`, {
    next: { revalidate: 60 },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Product API failed: ${response.status}`);
  const body = (await response.json()) as { data: Product };
  return body.data;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    const product = await loadProduct(decodeURIComponent(id));
    if (!product) return { title: "Product not found" };
    const description = (product.description || `${product.name} on ${BRAND.name}`).slice(0, 160);
    return {
      title: product.name,
      description,
      openGraph: { title: product.name, description, images: product.image_url ? [{ url: product.image_url }] : undefined },
    };
  } catch {
    return { title: "Product" };
  }
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await loadProduct(decodeURIComponent(id));
  if (!product) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    sku: product.sku,
    image: product.image_url ? [product.image_url] : undefined,
    brand: product.brand ? { "@type": "Brand", name: product.brand } : undefined,
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}/product/${encodeURIComponent(product.product_id)}`,
      priceCurrency: "INR",
      price: product.price,
      availability: product.in_stock === false ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
    },
  };

  return (
    <SiteLayout>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <ProductView product={product} />
    </SiteLayout>
  );
}
