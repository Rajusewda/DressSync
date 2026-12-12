"use client";

import SellerShell from "@/components/SellerShell";
import { EmptyState, ErrorState, PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import { useApiData } from "@/lib/hooks";
import { formatDate, formatINR } from "@/lib/format";

type Row = {
  order_number: string; status: string; placed_at: string | null; product_name: string; quantity: number;
  selected_size?: string | null; selected_color?: string | null; line_total: number; ship_to_city: string;
};

function Orders() {
  const { data, error, reload } = useApiData<{ items: Row[] }>("/api/seller/orders?page_size=50");
  const rows = data?.items ?? null;

  return (
    <>
      <PageHeader eyebrow="Fulfilment" title="Orders" text="Paid orders that include your products." />
      <div className="mt-8">
        {error ? <ErrorState compact message={error.message} network={error.network} onRetry={reload} /> : !rows ? <Skeleton className="h-48" /> : rows.length === 0 ? (
          <EmptyState icon="truck" title="No orders yet" text="Paid orders for your products will appear here." />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-white">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-line bg-mist text-xs uppercase tracking-wide text-muted">
                <tr><th className="px-4 py-3">Order</th><th className="px-4 py-3">Product</th><th className="px-4 py-3">Qty</th><th className="px-4 py-3">Ship to</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r, i) => (
                  <tr key={`${r.order_number}-${i}`}>
                    <td className="px-4 py-3"><p className="font-medium">{r.order_number}</p><p className="text-xs text-muted">{formatDate(r.placed_at)}</p></td>
                    <td className="px-4 py-3"><p>{r.product_name}</p><p className="text-xs text-muted">{[r.selected_size, r.selected_color].filter(Boolean).join(" · ")}</p></td>
                    <td className="px-4 py-3">{r.quantity}</td>
                    <td className="px-4 py-3">{r.ship_to_city}</td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-3 text-right font-medium">{formatINR(r.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

export default function SellerOrdersPage() {
  return <SellerShell><Orders /></SellerShell>;
}
