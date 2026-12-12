import type { Metadata } from "next";
import PortalRegister from "@/components/PortalRegister";

export default function SellerRegisterPage() {
  return <PortalRegister portal="seller" />;
}

export const metadata: Metadata = { title: "Sell on DressSync" };
