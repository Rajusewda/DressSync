import { API_BASE } from "@/lib/config";

export type Role = "customer" | "seller" | "delivery" | "admin";

export type Session = {
  id?: number;
  name?: string;
  full_name?: string;
  email?: string;
  role?: Role | string;
};

const ACCESS = "dresssync_access_token";
const REFRESH = "dresssync_refresh_token";
const USER = "dresssync_user";
export const AUTH_EVENT = "dresssync-auth";

function notify() {
  window.dispatchEvent(new Event(AUTH_EVENT));
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH);
}

/** Raw snapshot string; stable between renders so it is safe for useSyncExternalStore. */
export function getSessionSnapshot(): string {
  if (typeof window === "undefined") return "";
  if (!localStorage.getItem(ACCESS) || !localStorage.getItem(REFRESH)) return "";
  return localStorage.getItem(USER) || "";
}

export function parseSession(snapshot: string): Session | null {
  if (!snapshot) return null;
  try {
    const parsed = JSON.parse(snapshot) as Session;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function getSession(): Session | null {
  return parseSession(getSessionSnapshot());
}

export function subscribeAuth(listener: () => void) {
  window.addEventListener(AUTH_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(AUTH_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

export function saveSession(access: string, refresh: string, user: Session) {
  localStorage.setItem(ACCESS, access);
  localStorage.setItem(REFRESH, refresh);
  localStorage.setItem(USER, JSON.stringify(user));
  notify();
}

export function clearSession() {
  localStorage.removeItem(ACCESS);
  localStorage.removeItem(REFRESH);
  localStorage.removeItem(USER);
  notify();
}

export function displayName(session: Session | null): string {
  if (!session) return "";
  return session.full_name || session.name || session.email?.split("@")[0] || "there";
}

export const PORTAL_HOME: Record<string, string> = {
  customer: "/",
  seller: "/seller/dashboard",
  delivery: "/delivery/dashboard",
  admin: "/admin/dashboard",
};

export function getSafeNextPath(candidate: string | null | undefined) {
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) return null;
  try {
    const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
    const destination = new URL(candidate, origin);
    if (destination.origin !== origin || ["/login", "/register"].includes(destination.pathname)) return null;
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return null;
  }
}

let refreshInFlight: Promise<boolean> | null = null;

/** Exchange the refresh token for a new pair. Single-flight; clears the session if rejected. */
export function refreshTokens(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  const refresh = getRefreshToken();
  if (!refresh) return Promise.resolve(false);

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
        cache: "no-store",
      });
      if (response.status === 401 || response.status === 403) {
        clearSession();
        return false;
      }
      if (!response.ok) return false;
      const result = (await response.json()) as { data?: { access_token?: string; refresh_token?: string } };
      const access = result.data?.access_token;
      const next = result.data?.refresh_token;
      if (!access || !next) return false;
      localStorage.setItem(ACCESS, access);
      localStorage.setItem(REFRESH, next);
      return true;
    } catch {
      return false; // offline: keep the session, try again later
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function logout() {
  const refresh = getRefreshToken();
  clearSession();
  if (refresh) {
    try {
      await fetch(`${API_BASE}/api/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
        keepalive: true,
      });
    } catch {
      /* best effort */
    }
  }
}
