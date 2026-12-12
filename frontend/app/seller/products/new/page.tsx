"use client";

import SellerProductForm from "@/components/SellerProductForm";
import SellerShell from "@/components/SellerShell";
import { PageHeader } from "@/components/ui";

export default function NewProductPage() {
  return (
    <SellerShell>
      <PageHeader eyebrow="Catalogue" title="Add a product" />
      <SellerProductForm />
    </SellerShell>
  );
}
