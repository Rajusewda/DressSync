"use client";

import AdminShell from "@/components/AdminShell";
import ApplicationsPanel from "@/components/ApplicationsPanel";
import { PageHeader } from "@/components/ui";

export default function AdminSellersPage() {
  return (
    <AdminShell>
      <PageHeader eyebrow="Marketplace" title="Sellers" text="Approve new stores, or suspend a store to hide its listings." />
      <div className="mt-8"><ApplicationsPanel kind="sellers" title="Sellers" /></div>
    </AdminShell>
  );
}
