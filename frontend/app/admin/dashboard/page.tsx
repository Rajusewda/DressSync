"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import ApplicationsPanel from "@/components/ApplicationsPanel";
import { StatCard } from "@/components/PortalShell";
import { ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { api, isNetworkError } from "@/lib/api";

type Stats = {
  customers: number;
  sellers: { pending: number; approved: number; suspended: number };
  delivery_partners: { pending: number; approved: number };
  products: { active: number; total: number };
  orders: { confirmed: number; pending_payment: number };
};

function Overview() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<{ message: string; network: boolean } | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    api<Stats>("/api/admin/stats")
      .then((s) => { if (active) { setStats(s); setError(null); } })
      .catch((e: Error) => active && setError({ message: e.message, network: isNetworkError(e) }));
    return () => { active = false; };
  }, [reload]);

  const refresh = useCallback(() => setReload((n) => n + 1), []);

  return (
    <>
      <PageHeader eyebrow="Administration" title="Marketplace overview" text="Review new applications and keep an eye on the marketplace." />

      {error ? (
        <div className="mt-8"><ErrorState compact message={error.message} network={error.network} onRetry={() => { setError(null); refresh(); }} /></div>
      ) : !stats ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Customers" value={stats.customers} />
          <StatCard label="Sellers awaiting review" value={stats.sellers.pending} tone="warn" hint={`${stats.sellers.approved} approved`} />
          <StatCard label="Active products" value={stats.products.active} hint={`${stats.products.total} in total`} />
          <StatCard label="Confirmed orders" value={stats.orders.confirmed} hint={`${stats.orders.pending_payment} awaiting payment`} />
        </div>
      )}

      <div className="mt-12 grid gap-10 xl:grid-cols-2">
        <div>
          <ApplicationsPanel kind="sellers" title="Seller applications awaiting review" showFilters={false} limit={5} onChanged={refresh} />
          <Link href="/admin/sellers" className="mt-3 inline-block text-sm font-semibold text-violet hover:underline">Manage all sellers →</Link>
        </div>
        <div>
          <ApplicationsPanel kind="delivery-partners" title="Delivery applications awaiting review" showFilters={false} limit={5} onChanged={refresh} />
          <Link href="/admin/delivery" className="mt-3 inline-block text-sm font-semibold text-violet hover:underline">Manage all delivery partners →</Link>
        </div>
      </div>
    </>
  );
}

export default function AdminDashboardPage() {
  return <AdminShell><Overview /></AdminShell>;
}
