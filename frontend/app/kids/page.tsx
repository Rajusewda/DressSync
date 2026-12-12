import type { Metadata } from "next";
import CollectionPage from "@/components/CollectionPage";

export const metadata: Metadata = {
  title: "Kids' clothing",
  description: "Comfortable, playful clothing for kids on DressSync.",
};

export default function KidsPage() {
  return <CollectionPage title="Kids" audience="kids" subtitle="Comfortable, playful styles made for movement." />;
}
