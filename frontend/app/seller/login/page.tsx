import type { Metadata } from "next";
import PortalLogin from "@/components/PortalLogin";

export default function SellerLoginPage() {
  return <PortalLogin portal="seller" />;
}

export const metadata: Metadata = { title: "Seller sign in", robots: { index: false, follow: false } };
