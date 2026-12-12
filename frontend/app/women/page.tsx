import type { Metadata } from "next";
import CollectionPage from "@/components/CollectionPage";

export const metadata: Metadata = {
  title: "Women's clothing & accessories",
  description: "Shop women's dresses, tops, ethnic wear and accessories on DressSync.",
};

export default function WomenPage() {
  return <CollectionPage title="Women" audience="women" subtitle="Dresses, everyday separates, festive wear and the accessories that finish the look." />;
}
