"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Icon from "@/components/Icons";
import Logo from "@/components/Logo";
import { displayName, logout, PORTAL_HOME } from "@/lib/auth";
import { useCart, useSession, useWishlistIds } from "@/lib/hooks";
import { cn } from "@/lib/format";
import { fetchFacets } from "@/lib/products";

const RECENT_KEY = "dresssync_recent_searches";

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(list) ? list.filter((v) => typeof v === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

const NAV = [
  { href: "/women", label: "Women" },
  { href: "/men", label: "Men" },
  { href: "/kids", label: "Kids" },
  { href: "/shop", label: "All" },
  { href: "/deals", label: "Deals" },
];

const ACCOUNT_LINKS = [
  { href: "/account?section=profile", label: "My profile", icon: "user" },
  { href: "/account?section=orders", label: "My orders", icon: "package" },
  { href: "/account?section=wishlist", label: "Wishlist", icon: "heart" },
  { href: "/account?section=addresses", label: "Addresses", icon: "pin" },
  { href: "/account?section=security", label: "Login & security", icon: "lock" },
] as const;

function Badge({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-coral px-1 text-[10px] font-bold leading-[18px] text-ink">
      {n > 99 ? "99+" : n}
    </span>
  );
}

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const session = useSession();
  const { count: cartCount } = useCart();
  const wishCount = useWishlistIds().size;

  const [drawer, setDrawer] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [popular, setPopular] = useState<string[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Close overlays when the route changes (adjusting state during render, not in an effect).
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setDrawer(false);
    setSearchOpen(false);
    setMenuOpen(false);
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = drawer ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawer]);

  useEffect(() => {
    if (!searchOpen) return;
    searchRef.current?.focus();
    let active = true;
    // Real category names from the catalogue; silently absent if the API is down.
    fetchFacets()
      .then((f) => active && setPopular(f.categories.slice(0, 8).map((c) => c.name)))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [searchOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawer(false);
        setSearchOpen(false);
        setMenuOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, []);

  function toggleSearch() {
    if (!searchOpen) setRecent(readRecent());
    setSearchOpen((v) => !v);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q) {
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify([q, ...readRecent().filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 5)));
      } catch {
        /* storage unavailable */
      }
    }
    setSearchOpen(false);
    setDrawer(false);
    router.push(q ? `/shop?search=${encodeURIComponent(q)}` : "/shop");
  }

  async function onLogout() {
    setMenuOpen(false);
    await logout();
    router.push("/");
  }

  const role = session?.role;
  const name = displayName(session);
  const homeHref = role ? PORTAL_HOME[role] ?? "/" : "/";

  return (
    <>
      <div className="bg-ink text-white">
        <div className="container-x flex h-9 items-center justify-center text-xs tracking-wide">
          <Link href="/ai" className="group inline-flex items-center gap-2 text-white/90 hover:text-white">
            <Icon name="sparkle" size={14} className="text-cyan" />
            <span>Not sure what to wear? Ask your AI stylist</span>
            <Icon name="arrowRight" size={14} className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>

      <header
        className={cn(
          "sticky top-0 z-50 border-b bg-white/90 backdrop-blur-xl transition-shadow",
          scrolled ? "border-line shadow-[0_6px_20px_-14px_rgb(15_16_32/0.3)]" : "border-transparent",
        )}
      >
        <div className="container-x flex h-16 items-center gap-3 lg:h-[72px] lg:gap-8">
          <button type="button" className="btn btn-ghost -ml-2 !min-h-10 !px-2 lg:hidden" aria-label="Open menu" aria-expanded={drawer} onClick={() => setDrawer(true)}>
            <Icon name="menu" size={24} />
          </button>

          <Logo height={36} />

          <nav aria-label="Primary" className="ml-2 hidden items-center gap-1 lg:flex">
            {NAV.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative rounded-full px-3.5 py-2 text-sm font-medium transition-colors hover:bg-mist",
                    active && "text-ink after:absolute after:inset-x-3.5 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-ink",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link href="/ai" className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-violet-soft px-3.5 py-2 text-sm font-semibold text-violet transition-colors hover:bg-[#e3d9ff]">
              <Icon name="sparkle" size={15} /> AI Stylist
            </Link>
          </nav>

          <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
            <button type="button" className="btn btn-ghost relative !min-h-10 !w-10 !px-0" aria-label="Search" aria-expanded={searchOpen} onClick={toggleSearch}>
              <Icon name="search" />
            </button>
            <Link href="/wishlist" aria-label={`Wishlist, ${wishCount} items`} className="btn btn-ghost relative !min-h-10 !w-10 !px-0">
              <Icon name="heart" />
              <Badge n={wishCount} />
            </Link>
            <Link href="/cart" aria-label={`Bag, ${cartCount} items`} className="btn btn-ghost relative !min-h-10 !w-10 !px-0">
              <Icon name="bag" />
              <Badge n={cartCount} />
            </Link>

            {session ? (
              <div className="relative ml-1" ref={menuRef}>
                <button
                  type="button"
                  aria-label="Account menu"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                  className="grid h-10 w-10 place-items-center rounded-full bg-ink text-sm font-semibold text-white transition-transform hover:scale-105"
                >
                  {name.charAt(0).toUpperCase()}
                </button>
                {menuOpen && (
                  <div role="menu" className="animate-pop absolute right-0 top-12 z-[60] w-64 overflow-hidden rounded-2xl border border-line bg-white shadow-[var(--shadow-pop)]">
                    <div className="border-b border-line bg-mist px-4 py-3.5">
                      <p className="truncate font-semibold">Hello, {name}</p>
                      <p className="truncate text-xs text-muted">{session.email}</p>
                    </div>
                    <div className="p-1.5 text-sm">
                      {role === "customer" ? (
                        ACCOUNT_LINKS.map((l) => (
                          <Link key={l.href} role="menuitem" href={l.href} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-mist">
                            <Icon name={l.icon} size={18} className="text-muted" /> {l.label}
                          </Link>
                        ))
                      ) : (
                        <Link role="menuitem" href={homeHref} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-mist">
                          <Icon name="store" size={18} className="text-muted" /> Open dashboard
                        </Link>
                      )}
                    </div>
                    <div className="border-t border-line p-1.5">
                      <button type="button" role="menuitem" onClick={onLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-danger hover:bg-coral-soft">
                        <Icon name="logout" size={18} /> Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link href="/login" className="btn btn-primary btn-sm ml-1.5 max-sm:hidden">Sign in</Link>
                <Link href="/login" aria-label="Sign in" className="btn btn-ghost !min-h-10 !w-10 !px-0 sm:hidden"><Icon name="user" /></Link>
              </>
            )}
          </div>
        </div>

        {searchOpen && (
          <div className="animate-pop border-t border-line bg-white">
            <form onSubmit={submit} role="search" className="container-x flex items-center gap-3 py-3">
              <Icon name="search" className="shrink-0 text-muted" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dresses, shirts, kurtas, brands…"
                aria-label="Search products"
                className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
              />
              <button type="submit" className="btn btn-primary btn-sm">Search</button>
              <button type="button" aria-label="Close search" className="btn btn-ghost !min-h-9 !w-9 !px-0" onClick={() => setSearchOpen(false)}>
                <Icon name="close" size={18} />
              </button>
            </form>
            {(recent.length > 0 || popular.length > 0) && (
              <div className="container-x space-y-4 border-t border-line py-4">
                {recent.length > 0 && (
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="eyebrow">Recent searches</p>
                      <button type="button" className="text-xs font-medium text-violet hover:underline" onClick={() => { try { localStorage.removeItem(RECENT_KEY); } catch { /* ignore */ } setRecent([]); }}>Clear</button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recent.map((r) => (
                        <Link key={r} href={`/shop?search=${encodeURIComponent(r)}`} className="chip"><Icon name="search" size={14} className="text-muted" /> {r}</Link>
                      ))}
                    </div>
                  </div>
                )}
                {popular.length > 0 && (
                  <div>
                    <p className="eyebrow mb-2">Browse categories</p>
                    <div className="flex flex-wrap gap-2">
                      {popular.map((c) => (
                        <Link key={c} href={`/shop?category=${encodeURIComponent(c)}`} className="chip">{c}</Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {drawer && (
        <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[min(88vw,360px)] flex-col bg-white shadow-[var(--shadow-pop)] animate-pop">
            <div className="flex h-16 items-center justify-between px-4">
              <Logo height={34} />
              <button type="button" className="btn btn-ghost !min-h-10 !w-10 !px-0" aria-label="Close menu" onClick={() => setDrawer(false)}>
                <Icon name="close" />
              </button>
            </div>
            <form onSubmit={submit} role="search" className="px-4 pb-3">
              <div className="relative">
                <Icon name="search" size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products" aria-label="Search products" className="field pl-10" />
              </div>
            </form>
            <nav aria-label="Mobile" className="flex-1 overflow-y-auto px-2 pb-6">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className="flex items-center justify-between rounded-xl px-3 py-3.5 text-lg font-medium hover:bg-mist">
                  {item.label} <Icon name="chevronRight" size={18} className="text-muted" />
                </Link>
              ))}
              <Link href="/ai" className="mt-2 flex items-center gap-2 rounded-xl bg-violet-soft px-3 py-3.5 text-lg font-semibold text-violet">
                <Icon name="sparkle" /> AI Stylist
              </Link>
              <div className="my-4 border-t border-line" />
              {session ? (
                <>
                  <Link href={role === "customer" ? "/account?section=orders" : homeHref} className="block rounded-xl px-3 py-3 hover:bg-mist">
                    {role === "customer" ? "My orders" : "Dashboard"}
                  </Link>
                  <button type="button" onClick={() => { setDrawer(false); void onLogout(); }} className="block w-full rounded-xl px-3 py-3 text-left font-semibold text-danger hover:bg-coral-soft">
                    Sign out
                  </button>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2 px-2">
                  <Link href="/login" className="btn btn-primary">Sign in</Link>
                  <Link href="/register" className="btn btn-outline">Create account</Link>
                </div>
              )}
              <div className="mt-6 px-3 text-xs text-muted">
                <Link href="/seller/login" className="underline-offset-2 hover:underline">Sell on DressSync</Link>
              </div>
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
