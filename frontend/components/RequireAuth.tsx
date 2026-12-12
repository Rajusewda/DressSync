"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { clearSession, getSession, PORTAL_HOME } from "@/lib/auth";

type Props = {
  roles: string[];
  /** Where to send signed-out visitors */
  loginPath?: string;
  children: React.ReactNode;
};

/**
 * Client-side route guard. The server remains the real authority (every API call is
 * authorised); this just keeps signed-out visitors off account pages and revalidates
 * the stored session against the API once per mount.
 */
export default function RequireAuth({ roles, loginPath = "/login", children }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<"checking" | "ok" | "offline">("checking");

  useEffect(() => {
    let active = true;
    const here = typeof window === "undefined" ? pathname : `${pathname}${window.location.search}`;
    const goLogin = () => router.replace(`${loginPath}?next=${encodeURIComponent(here)}`);

    const stored = getSession();
    if (!stored) {
      goLogin();
      return;
    }
    if (!stored.role || !roles.includes(stored.role)) {
      router.replace(PORTAL_HOME[stored.role ?? ""] ?? "/");
      return;
    }

    api<{ role?: string }>("/profile")
      .then((profile) => {
        if (!active) return;
        if (!profile.role || !roles.includes(profile.role)) {
          router.replace(PORTAL_HOME[profile.role ?? ""] ?? "/");
          return;
        }
        setState("ok");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearSession();
          goLogin();
        } else {
          setState("offline");
        }
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (state === "ok") return <>{children}</>;

  if (state === "offline") {
    return (
      <div className="container-x py-24 text-center">
        <p className="font-medium">We couldn’t reach DressSync.</p>
        <p className="mt-1 text-sm text-muted">Check your connection and try again.</p>
        <button type="button" className="btn btn-primary mt-6" onClick={() => window.location.reload()}>Retry</button>
      </div>
    );
  }

  return (
    <div className="grid min-h-[50vh] place-items-center text-muted" aria-busy="true">
      <Spinner className="h-7 w-7" />
    </div>
  );
}
