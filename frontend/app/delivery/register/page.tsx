import type { Metadata } from "next";
import PortalRegister from "@/components/PortalRegister";

export default function DeliveryRegisterPage() {
  return <PortalRegister portal="delivery" />;
}

export const metadata: Metadata = { title: "Become a delivery partner" };
