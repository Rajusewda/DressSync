"use client";

import { use } from "react";
import SellerProductForm from "@/components/SellerProductForm";
import SellerShell from "@/components/SellerShell";
import { ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { useApiData } from "@/lib/hooks";
import type { Product } from "@/lib/products";

function Loader({ id }: { id: string }) {
  const { data: product, error, reload } = useApiData<Product & { is_active: boolean }>(`/api/seller/products/${encodeURIComponent(id)}`);

  if (error) return <div className="mt-8"><ErrorState compact message={error.message} network={error.network} onRetry={reload} /></div>;
  if (!product) return <Skeleton className="mt-8 h-96" />;
  return <SellerProductForm product={product} />;
}

export default function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <SellerShell>
      <PageHeader eyebrow="Catalogue" title="Edit product" />
      <Loader id={decodeURIComponent(id)} />
    </SellerShell>
  );
}
