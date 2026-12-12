export type ToastTone = "success" | "error" | "info";
export type ToastDetail = { id: number; message: string; tone: ToastTone };

export const TOAST_EVENT = "dresssync-toast";

/** Show a short, accessible notification from anywhere (client side). */
export function toast(message: string, tone: ToastTone = "success") {
  if (typeof window === "undefined") return;
  const detail: ToastDetail = { id: Date.now() + Math.random(), message, tone };
  window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail }));
}
