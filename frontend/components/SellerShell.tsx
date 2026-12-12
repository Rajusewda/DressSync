"use client";

import PortalShell, { type PortalNavItem } from "@/components/PortalShell";

const NAV: PortalNavItem[] = [
  { href: "/seller/dashboard", label: "Overview", icon: "chart" },
  { href: "/seller/products", label: "Products", icon: "package" },
  { href: "/seller/orders", label: "Orders", icon: "truck" },
];

export default function SellerShell({ children }: { children: React.ReactNode }) {
  return <PortalShell role="seller" loginPath="/seller/login" label="Seller" nav={NAV}>{children}</PortalShell>;
}
