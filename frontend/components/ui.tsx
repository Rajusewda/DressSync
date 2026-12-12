import Link from "next/link";
import Icon, { type IconName } from "@/components/Icons";
import { API_BASE } from "@/lib/config";
import { cn } from "@/lib/format";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton", className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cn("inline-block h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent", className)}
    />
  );
}

export function EmptyState({
  icon = "bag",
  title,
  text,
  action,
  secondary,
}: {
  icon?: IconName;
  title: string;
  text?: string;
  action?: { href: string; label: string };
  secondary?: { href: string; label: string };
}) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center rounded-3xl border border-line bg-white px-6 py-14 text-center sm:px-10">
      <span className="relative grid h-20 w-20 place-items-center rounded-full bg-violet-soft text-violet">
        <span className="absolute -right-1 top-1 h-3.5 w-3.5 rounded-full bg-coral" aria-hidden="true" />
        <span className="absolute -left-2 bottom-3 h-2.5 w-2.5 rounded-full bg-cyan" aria-hidden="true" />
        <Icon name={icon} size={32} />
      </span>
      <h2 className="display mt-6 text-3xl sm:text-4xl">{title}</h2>
      {text && <p className="mt-2 max-w-sm text-muted">{text}</p>}
      {(action || secondary) && (
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {action && <Link href={action.href} className="btn btn-primary">{action.label}</Link>}
          {secondary && <Link href={secondary.href} className="btn btn-outline">{secondary.label}</Link>}
        </div>
      )}
    </div>
  );
}

/**
 * Real errors are never hidden: `message` is whatever the API/network layer reported.
 * `network` adds a plain-language explanation (and, in development only, where the API was expected).
 */
export function ErrorState({
  title,
  message,
  network = false,
  onRetry,
  compact = false,
  className,
}: {
  title?: string;
  message: string;
  network?: boolean;
  onRetry?: () => void;
  compact?: boolean;
  className?: string;
}) {
  const heading = title ?? (network ? "We can’t reach the store right now" : "Something went wrong");
  return (
    <div role="alert" className={cn("mx-auto flex max-w-xl flex-col items-center rounded-3xl border border-danger/20 bg-white text-center", compact ? "px-5 py-8" : "px-6 py-14 sm:px-10", className)}>
      <span className="grid h-14 w-14 place-items-center rounded-full bg-coral-soft text-danger">
        <Icon name={network ? "alert" : "info"} size={26} />
      </span>
      <h2 className={cn("display mt-5", compact ? "text-2xl" : "text-3xl")}>{heading}</h2>
      <p className="mt-2 max-w-md text-sm text-ink-soft">{message}</p>
      {network && (
        <p className="mt-2 max-w-md text-xs text-muted">
          {process.env.NODE_ENV !== "production"
            ? `Development tip: nothing answered at ${API_BASE}. Start the API (or fix NEXT_PUBLIC_API_URL) and retry.`
            : "This is usually temporary. Please check your connection and try again in a moment."}
        </p>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn btn-primary mt-6">
          <Icon name="refresh" size={16} /> Try again
        </button>
      )}
    </div>
  );
}

export function Alert({
  tone = "error",
  children,
  className,
}: {
  tone?: "error" | "success" | "info";
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    error: "border-danger/25 bg-coral-soft text-danger",
    success: "border-success/25 bg-[#e8f7f0] text-success",
    info: "border-violet/20 bg-violet-soft text-ink-soft",
  } as const;
  return (
    <p role={tone === "error" ? "alert" : "status"} className={cn("rounded-xl border px-4 py-3 text-sm", tones[tone], className)}>
      {children}
    </p>
  );
}

export function PageHeader({
  eyebrow,
  title,
  text,
  children,
}: {
  eyebrow?: string;
  title: string;
  text?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="display mt-2 text-4xl sm:text-5xl">{title}</h1>
        {text && <p className="mt-3 max-w-xl text-muted">{text}</p>}
      </div>
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    confirmed: "bg-[#e8f7f0] text-success",
    approved: "bg-[#e8f7f0] text-success",
    paid: "bg-[#e8f7f0] text-success",
    delivered: "bg-[#e8f7f0] text-success",
    pending: "bg-[#fff6e0] text-[#946200]",
    pending_payment: "bg-[#fff6e0] text-[#946200]",
    created: "bg-[#fff6e0] text-[#946200]",
    shipped: "bg-violet-soft text-violet",
    out_for_delivery: "bg-violet-soft text-violet",
    rejected: "bg-coral-soft text-danger",
    suspended: "bg-coral-soft text-danger",
    failed: "bg-coral-soft text-danger",
    payment_failed: "bg-coral-soft text-danger",
    expired: "bg-mist text-muted",
    inactive: "bg-mist text-muted",
  };
  return <span className={cn("badge capitalize", map[status] ?? "bg-mist text-muted")}>{status.replace(/_/g, " ")}</span>;
}
