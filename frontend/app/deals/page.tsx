import type { Metadata } from "next";
import CollectionPage from "@/components/CollectionPage";

export const metadata: Metadata = {
  title: "Deals under ₹1,500",
  description: "Great-value clothing and accessories under ₹1,500 on DressSync.",
};

// The catalogue has no discount field, so "Deals" honestly means great value:
// everything priced at ₹1,500 or less, cheapest first.
export default function DealsPage() {
  return (
    <CollectionPage
      eyebrow="Great value"
      title="Under ₹1,500"
      subtitle="Wardrobe staples at friendly prices, sorted from lowest to highest."
      maxPriceCap={1500}
      defaultSort="price_asc"
    />
  );
}
