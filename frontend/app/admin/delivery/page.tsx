"use client";

import AdminShell from "@/components/AdminShell";
import ApplicationsPanel from "@/components/ApplicationsPanel";
import { PageHeader } from "@/components/ui";

export default function AdminDeliveryPage() {
  return (
    <AdminShell>
      <PageHeader eyebrow="Marketplace" title="Delivery partners" text="Review and manage delivery partner applications." />
      <div className="mt-8"><ApplicationsPanel kind="delivery-partners" title="Delivery partners" /></div>
    </AdminShell>
  );
}
