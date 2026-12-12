"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/Icons";
import Logo from "@/components/Logo";
import RequireAuth from "@/components/RequireAuth";
import { displayName, logout } from "@/lib/auth";
import { cn } from "@/lib/format";
import { useSession } from "@/lib/hooks";

export type PortalNavItem = { href: string; label: string; icon: IconName };

function Shell({ label, nav, children }: { label: string; nav: PortalNavItem[]; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();

  return (
    <div className="min-h-dvh bg-paper">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur-xl">
        <div className="container-x flex h-16 items-center gap-4">
          <Logo height={36} />
          <span className="badge hidden bg-ink text-white sm:inline-flex">{label}</span>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden max-w-[180px] truncate text-muted sm:block">{displayName(session)}</span>
            <button type="button" onClick={async () => { await logout(); router.replace("/"); }} className="btn btn-outline btn-sm">
              <Icon name="logout" size={16} /> Sign out
            </button>
          </div>
        </div>
        <nav aria-label={`${label} navigation`} className="container-x flex gap-1 overflow-x-auto no-scrollbar pb-2">
          {nav.map((item) => {
            const active = pathname === item.href || (item.href !== nav[0].href && pathname.startsWith(item.href));
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cn("inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors", active ? "bg-ink text-white" : "text-ink-soft hover:bg-mist")}>
                <Icon name={item.icon} size={16} /> {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main id="main" className="container-x py-8 sm:py-10">{children}</main>
    </div>
  );
}

export default function PortalShell({
  role,
  loginPath,
  label,
  nav,
  children,
}: {
  role: string;
  loginPath: string;
  label: string;
  nav: PortalNavItem[];
  children: React.ReactNode;
}) {
  return (
    <RequireAuth roles={[role]} loginPath={loginPath}>
      <Shell label={label} nav={nav}>{children}</Shell>
    </RequireAuth>
  );
}

export function StatCard({ label, value, hint, tone = "default" }: { label: string; value: string | number; hint?: string; tone?: "default" | "warn" }) {
  return (
    <div className="card p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("display mt-2 text-4xl", tone === "warn" && Number(value) > 0 && "text-coral")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
