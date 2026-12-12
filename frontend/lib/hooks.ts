"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { api, isNetworkError } from "@/lib/api";
import { getSessionSnapshot, parseSession, subscribeAuth } from "@/lib/auth";
import {
  getCartSnapshot,
  getWishlistSnapshot,
  subscribeToStore,
  type CartItem,
} from "@/lib/store";

export function useSession() {
  const snapshot = useSyncExternalStore(subscribeAuth, getSessionSnapshot, () => "");
  return useMemo(() => parseSession(snapshot), [snapshot]);
}

export function useCart() {
  const snapshot = useSyncExternalStore(subscribeToStore, getCartSnapshot, () => "[]");
  return useMemo(() => {
    let items: CartItem[] = [];
    try {
      items = JSON.parse(snapshot) as CartItem[];
    } catch {
      items = [];
    }
    const count = items.reduce((n, i) => n + i.quantity, 0);
    const subtotal = items.reduce((n, i) => n + Number(i.price) * i.quantity, 0);
    return { items, count, subtotal };
  }, [snapshot]);
}

export function useWishlistIds() {
  const snapshot = useSyncExternalStore(subscribeToStore, getWishlistSnapshot, () => "[]");
  return useMemo(() => {
    try {
      return new Set(JSON.parse(snapshot) as string[]);
    } catch {
      return new Set<string>();
    }
  }, [snapshot]);
}

/** Fetch an authenticated API path with loading / error / reload handling. Errors are surfaced, never swallowed. */
export function useApiData<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data?: T; error?: { message: string; network: boolean } } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) return;
    let active = true;
    api<T>(path)
      .then((data) => active && setState({ path, data }))
      .catch((e: Error) => active && setState({ path, error: { message: e.message, network: isNetworkError(e) } }));
    return () => {
      active = false;
    };
  }, [path, tick]);

  const current = state && state.path === path ? state : null;
  const reload = useCallback(() => {
    setState(null);
    setTick((n) => n + 1);
  }, []);

  return { data: current?.data, error: current?.error, loading: !current, reload };
}
