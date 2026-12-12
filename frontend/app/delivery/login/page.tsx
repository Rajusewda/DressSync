import type { Metadata } from "next";
import PortalLogin from "@/components/PortalLogin";

export default function DeliveryLoginPage() {
  return <PortalLogin portal="delivery" />;
}

export const metadata: Metadata = { title: "Delivery partner sign in", robots: { index: false, follow: false } };
