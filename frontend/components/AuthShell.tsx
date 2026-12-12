import Link from "next/link";
import Icon, { type IconName } from "@/components/Icons";
import Logo from "@/components/Logo";

export type PortalType = "customer" | "seller" | "delivery" | "admin";

export const PORTAL_COPY: Record<PortalType, { eyebrow: string; tag: string; heading: string; text: string; points: [IconName, string][] }> = {
  customer: {
    eyebrow: "Your style journey",
    tag: "Style meets intelligence",
    heading: "Good style. Smarter choices.",
    text: "Find pieces that fit your taste, your occasion and your budget.",
    points: [["sparkle", "An AI stylist that understands what you mean"], ["heart", "Wishlist and bag that follow you across devices"], ["shield", "Secure checkout with Razorpay"]],
  },
  seller: {
    eyebrow: "Your business, your growth",
    tag: "Built for sellers",
    heading: "Make your store stand out.",
    text: "List products, manage stock and reach customers who are ready to buy.",
    points: [["store", "Your own storefront on DressSync"], ["sparkle", "Listings are indexed for AI-powered discovery"], ["chart", "Track orders and revenue in one place"]],
  },
  delivery: {
    eyebrow: "Every delivery matters",
    tag: "Deliver with confidence",
    heading: "Every order moves us forward.",
    text: "Join the network that gets fashion to customers’ doors.",
    points: [["truck", "Be part of the DressSync delivery network"], ["pin", "Work in the area you know best"], ["shield", "Verified partners only"]],
  },
  admin: {
    eyebrow: "DressSync management",
    tag: "Manage with clarity",
    heading: "One platform. Clear oversight.",
    text: "Review seller applications and keep the marketplace healthy.",
    points: [["shield", "Authorised administrators only"], ["store", "Approve and manage sellers"], ["package", "Marketplace health at a glance"]],
  },
};

export default function AuthShell({ portal, children }: { portal: PortalType; children: React.ReactNode }) {
  const copy = PORTAL_COPY[portal];
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <section className="flex flex-col px-5 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between">
          <Logo height={42} />
          <Link href="/" className="text-sm text-muted hover:text-ink">← Back to store</Link>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</div>
      </section>

      <aside className="relative hidden overflow-hidden bg-ink text-white lg:block" aria-hidden="true">
        <div className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full bg-violet-brand/40 blur-[110px]" />
        <div className="absolute -bottom-32 right-0 h-[420px] w-[420px] rounded-full bg-cyan/25 blur-[120px]" />
        <div className="absolute bottom-24 right-16 h-40 w-40 rounded-full bg-coral/20 blur-[80px]" />
        <div className="relative flex h-full flex-col justify-end p-14 xl:p-20">
          <p className="eyebrow !text-white/60">{copy.tag}</p>
          <h2 className="display mt-4 max-w-md text-6xl leading-[1.02]">{copy.heading}</h2>
          <p className="mt-5 max-w-sm text-lg text-white/70">{copy.text}</p>
          <ul className="mt-10 space-y-4">
            {copy.points.map(([icon, text]) => (
              <li key={text} className="flex items-center gap-3 text-sm text-white/85">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-cyan"><Icon name={icon} size={18} /></span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

export function AuthHeading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="mb-8">
      <p className="eyebrow !text-violet">{eyebrow}</p>
      <h1 className="display mt-3 text-5xl">{title}</h1>
      {text && <p className="mt-3 text-muted">{text}</p>}
    </div>
  );
}
