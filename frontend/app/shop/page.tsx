import type { Metadata } from "next";
import CollectionPage from "@/components/CollectionPage";

export const metadata: Metadata = {
  title: "Shop all",
  description: "Browse the full DressSync catalogue of clothing and accessories.",
};

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ search?: string }> }) {
  const { search } = await searchParams;
  const term = (search || "").trim().slice(0, 200);
  return (
    <CollectionPage
      eyebrow={term ? "Search results" : "The full collection"}
      title={term ? `“${term}”` : "Shop all"}
      subtitle={term ? undefined : "Everything on DressSync, filterable by category, brand and price."}
      search={term || undefined}
    />
  );
}
