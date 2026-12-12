import type { Metadata } from "next";
import PortalRegister from "@/components/PortalRegister";

export default function RegisterPage() {
  return <PortalRegister portal="customer" />;
}

export const metadata: Metadata = { title: "Create your account" };
