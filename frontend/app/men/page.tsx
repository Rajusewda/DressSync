import type { Metadata } from "next";
import CollectionPage from "@/components/CollectionPage";

export const metadata: Metadata = {
  title: "Men's clothing & accessories",
  description: "Shop men's shirts, tees, kurtas and accessories on DressSync.",
};

export default function MenPage() {
  return <CollectionPage title="Men" audience="men" subtitle="Everyday essentials, considered layers and sharper occasion wear." />;
}
