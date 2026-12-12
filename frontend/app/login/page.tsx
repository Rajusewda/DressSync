import type { Metadata } from "next";
import PortalLogin from "@/components/PortalLogin";

export default function LoginPage() {
  return <PortalLogin portal="customer" />;
}

export const metadata: Metadata = { title: "Sign in" };
