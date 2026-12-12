"use client";

import { useEffect } from "react";
import { useSession } from "@/lib/hooks";
import { syncStoreWithAccount } from "@/lib/store";

/** Loads the signed-in customer's cart/wishlist from the API and merges any guest items. */
export default function StoreSync() {
  const session = useSession();
  const key = session?.role === "customer" ? String(session.id ?? session.email) : "";

  useEffect(() => {
    if (key) void syncStoreWithAccount();
  }, [key]);

  return null;
}
