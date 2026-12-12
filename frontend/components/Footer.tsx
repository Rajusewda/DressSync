import Link from "next/link";
import Logo from "@/components/Logo";

const COLUMNS = [
  {
    title: "Shop",
    links: [
      ["Women", "/women"],
      ["Men", "/men"],
      ["Kids", "/kids"],
      ["All products", "/shop"],
      ["Deals", "/deals"],
    ],
  },
  {
    title: "Discover",
    links: [
      ["AI Stylist", "/ai"],
      ["Wishlist", "/wishlist"],
      ["Bag", "/cart"],
    ],
  },
  {
    title: "Account",
    links: [
      ["Sign in", "/login"],
      ["Create account", "/register"],
      ["My orders", "/account?section=orders"],
      ["Addresses", "/account?section=addresses"],
    ],
  },
  {
    title: "Partner with us",
    links: [
      ["Sell on DressSync", "/seller/register"],
      ["Seller sign in", "/seller/login"],
      ["Become a delivery partner", "/delivery/register"],
    ],
  },
] as const;

export default function Footer() {
  return (
    <footer className="mt-24 bg-ink text-white">
      <div className="container-x grid gap-12 py-14 lg:grid-cols-[1.3fr_2fr]">
        <div>
          <Logo variant="dark" height={44} />
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/65">
            A fashion marketplace with an AI stylist that understands your taste, your occasion and your budget.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-white/50">{col.title}</h2>
              <ul className="mt-4 space-y-2.5 text-sm">
                {col.links.map(([label, href]) => (
                  <li key={label}>
                    <Link href={href} className="text-white/80 transition-colors hover:text-white">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-x flex flex-col gap-2 py-6 text-xs text-white/50 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} DressSync. All rights reserved.</p>
          <p>Prices in INR · Secure payments by Razorpay</p>
        </div>
      </div>
    </footer>
  );
}
