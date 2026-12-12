import { API_BASE } from "@/lib/config";
import { clearSession, getAccessToken, refreshTokens } from "@/lib/auth";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type ErrorBody = {
  detail?: unknown;
  error?: { message?: string; code?: string };
  message?: string;
};

/** The API answers errors as {detail: string | [{msg}]} or {error: {message}}. */
export function messageFrom(body: unknown, fallback: string): string {
  const b = (body ?? {}) as ErrorBody;
  if (typeof b.detail === "string" && b.detail) return b.detail;
  if (Array.isArray(b.detail) && b.detail.length) {
    const first = b.detail[0] as { msg?: string; loc?: unknown[] };
    const field = Array.isArray(first?.loc) ? String(first.loc[first.loc.length - 1] ?? "") : "";
    const msg = (first?.msg || "").replace(/^Value error, /, "");
    if (msg) return field && field !== "body" ? `${field.replace(/_/g, " ")}: ${msg}` : msg;
  }
  if (b.detail && typeof b.detail === "object" && typeof (b.detail as { message?: string }).message === "string") {
    return (b.detail as { message: string }).message;
  }
  if (b.error?.message) return b.error.message;
  if (typeof b.message === "string" && b.message) return b.message;
  return fallback;
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
  headers?: Record<string, string>;
};

async function send(path: string, { method = "GET", body, auth = true, signal, headers = {} }: Options) {
  const h: Record<string, string> = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (auth) {
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
  }
  return fetch(`${API_BASE}${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
  });
}

/**
 * Typed fetch wrapper: attaches the bearer token, refreshes it once on 401,
 * unwraps `{ data }` and normalises every failure into an ApiError.
 */
export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const auth = options.auth !== false;
  let response: Response;
  try {
    response = await send(path, options);
    if (response.status === 401 && auth && getAccessToken()) {
      if (await refreshTokens()) response = await send(path, options);
      else if (!getAccessToken()) clearSession();
    }
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw error;
    throw new ApiError("Unable to reach the server. Check your connection and try again.", 0, "NETWORK");
  }

  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!response.ok) {
    const code = (json as ErrorBody | null)?.error?.code;
    throw new ApiError(messageFrom(json, `Request failed (${response.status})`), response.status, code);
  }

  const wrapped = json as { data?: T } | null;
  return (wrapped && "data" in wrapped ? wrapped.data : json) as T;
}

/** True when the request never reached the API (server down, offline, CORS, wrong URL). */
export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.code === "NETWORK";
}
