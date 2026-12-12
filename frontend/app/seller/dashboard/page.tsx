"use client";

import Link from "next/link";
import { StatCard } from "@/components/PortalShell";
import SellerShell from "@/components/SellerShell";
import { ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { useApiData } from "@/lib/hooks";
import { formatINR } from "@/lib/format";

type Dashboard = {
  store_name: string;
  products: { total: number; active: number; low_stock: number; out_of_stock: number };
  sales: { orders: number; units_sold: number; revenue: number };
  low_stock_threshold: number;
};

function Overview() {
  const { data, error, reload } = useApiData<Dashboard>("/api/seller/dashboard");

  if (error) return <ErrorState message={error.message} network={error.network} onRetry={reload} />;

  return (
    <>
      <PageHeader eyebrow="Seller overview" title={data?.store_name ?? "Your store"}>
        <Link href="/seller/products/new" className="btn btn-primary">Add a product</Link>
      </PageHeader>

      {!data ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Revenue (paid orders)" value={formatINR(data.sales.revenue)} hint={`${data.sales.orders} orders`} />
            <StatCard label="Units sold" value={data.sales.units_sold} />
            <StatCard label="Active products" value={data.products.active} hint={`${data.products.total} in total`} />
            <StatCard label="Needs attention" value={data.products.low_stock + data.products.out_of_stock} tone="warn" hint={`${data.products.low_stock} low · ${data.products.out_of_stock} out of stock`} />
          </div>
          {data.products.total === 0 && (
            <div className="card mt-8 p-8 text-center">
              <h2 className="display text-3xl">List your first product</h2>
              <p className="mx-auto mt-2 max-w-md text-muted">Add a photo, price and a few details. New products become searchable by the AI stylist automatically.</p>
              <Link href="/seller/products/new" className="btn btn-primary mt-6">Add product</Link>
            </div>
          )}
        </>
      )}
    </>
  );
}

export default function SellerDashboardPage() {
  return <SellerShell><Overview /></SellerShell>;
}
