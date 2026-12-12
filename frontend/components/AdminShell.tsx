"use client";

import PortalShell, { type PortalNavItem } from "@/components/PortalShell";

const NAV: PortalNavItem[] = [
  { href: "/admin/dashboard", label: "Overview", icon: "chart" },
  { href: "/admin/sellers", label: "Sellers", icon: "store" },
  { href: "/admin/delivery", label: "Delivery partners", icon: "truck" },
];

export default function AdminShell({ children }: { children: React.ReactNode }) {
  return <PortalShell role="admin" loginPath="/admin/login" label="Admin" nav={NAV}>{children}</PortalShell>;
}
