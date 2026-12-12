"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icons";
import { TOAST_EVENT, type ToastDetail } from "@/lib/toast";
import { cn } from "@/lib/format";

const TONE = {
  success: { icon: "check", ring: "bg-success" },
  error: { icon: "alert", ring: "bg-danger" },
  info: { icon: "info", ring: "bg-violet" },
} as const;

export default function Toaster() {
  const [items, setItems] = useState<ToastDetail[]>([]);

  useEffect(() => {
    const timers = new Map<number, ReturnType<typeof setTimeout>>();
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastDetail>).detail;
      setItems((list) => [...list.slice(-2), detail]);
      timers.set(
        detail.id,
        setTimeout(() => setItems((list) => list.filter((t) => t.id !== detail.id)), detail.tone === "error" ? 5000 : 2800),
      );
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-24 z-[90] flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-24 sm:w-[340px] sm:items-stretch lg:bottom-6 lg:top-auto"
    >
      {items.map((t) => (
        <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className="animate-pop pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-[var(--shadow-pop)]">
          <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-white", TONE[t.tone].ring)}>
            <Icon name={TONE[t.tone].icon} size={14} />
          </span>
          <span className="min-w-0 flex-1">{t.message}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))} className="shrink-0 rounded-full p-1 text-white/60 hover:text-white">
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
