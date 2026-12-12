export const BRAND = {
  name: "DressSync",
  tagline: "AI-powered fashion & accessories",
} as const;

/** Browser-side API origin. */
export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

/** Server-side API origin (server components / route handlers). */
export const SERVER_API_BASE = (
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
).replace(/\/$/, "");
