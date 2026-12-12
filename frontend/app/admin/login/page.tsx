import type { Metadata } from "next";
import PortalLogin from "@/components/PortalLogin";

export default function AdminLoginPage() {
  return <PortalLogin portal="admin" />;
}

export const metadata: Metadata = { title: "Admin sign in", robots: { index: false, follow: false } };
