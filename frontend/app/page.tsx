import Link from "next/link";
import Icon from "@/components/Icons";
import ProductCard from "@/components/ProductCard";
import ProductImage from "@/components/ProductImage";
import Reveal from "@/components/Reveal";
import SiteLayout from "@/components/SiteLayout";
import { ErrorState } from "@/components/ui";
import { fetchProductsServer } from "@/lib/server";
import { productHref } from "@/lib/products";

const COLLECTIONS = [
  { href: "/women", label: "Women", audience: "women", tone: "from-violet-soft to-white" },
  { href: "/men", label: "Men", audience: "men", tone: "from-[#e1f8fc] to-white" },
  { href: "/kids", label: "Kids", audience: "kids", tone: "from-coral-soft to-white" },
] as const;

const PROMISES = [
  { icon: "sparkle", title: "Styled by AI", text: "Describe an occasion and get pieces picked from the real catalogue." },
  { icon: "truck", title: "Free delivery", text: "No shipping charges on any order." },
  { icon: "shield", title: "Secure checkout", text: "Pay with UPI, cards or net banking through Razorpay." },
] as const;

export default async function HomePage() {
  const [latest, ...covers] = await Promise.all([
    fetchProductsServer({ sort: "newest", page_size: 8 }),
    ...COLLECTIONS.map((c) => fetchProductsServer({ audience: c.audience, page_size: 1 })),
  ]);

  const featured = latest?.items ?? [];
  const heroTiles = featured.slice(0, 3);

  return (
    <SiteLayout>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-br from-violet-soft/70 via-paper to-[#e6f9fd]/60" aria-hidden="true" />
        <div className="container-x grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.05fr_1fr] lg:py-24">
          <div className="animate-fade-up">
            <p className="eyebrow inline-flex items-center gap-2 !text-violet"><Icon name="sparkle" size={14} /> AI-powered fashion & accessories</p>
            <h1 className="display mt-5 text-[3.2rem] leading-[0.98] sm:text-7xl xl:text-[5.5rem]">
              Dress the way <span className="ai-text italic">you</span> feel.
            </h1>
            <p className="mt-6 max-w-lg text-lg text-ink-soft">
              A curated marketplace with a personal stylist built in. Tell us the occasion, the mood and your budget — we’ll find what suits you.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/shop" className="btn btn-primary !min-h-14 px-8 text-base">Shop the collection</Link>
              <Link href="/ai" className="btn btn-outline !min-h-14 px-8 text-base"><Icon name="sparkle" size={18} /> Ask the AI stylist</Link>
            </div>
          </div>

          <div className="relative mx-auto grid w-full max-w-xl grid-cols-6 gap-3 sm:gap-4" aria-label="New arrivals">
            {heroTiles.length >= 3 ? (
              <>
                <Link href={productHref(heroTiles[0].product_id)} className="group col-span-4 row-span-2 aspect-[4/5] overflow-hidden rounded-3xl bg-mist shadow-[var(--shadow-card)]">
                  <ProductImage src={heroTiles[0].image_url} alt={heroTiles[0].name} priority className="transition-transform duration-700 group-hover:scale-105" />
                </Link>
                <Link href={productHref(heroTiles[1].product_id)} className="group col-span-2 aspect-square overflow-hidden rounded-3xl bg-mist shadow-[var(--shadow-card)]">
                  <ProductImage src={heroTiles[1].image_url} alt={heroTiles[1].name} priority className="transition-transform duration-700 group-hover:scale-105" />
                </Link>
                <Link href={productHref(heroTiles[2].product_id)} className="group col-span-2 aspect-square overflow-hidden rounded-3xl bg-mist shadow-[var(--shadow-card)]">
                  <ProductImage src={heroTiles[2].image_url} alt={heroTiles[2].name} className="transition-transform duration-700 group-hover:scale-105" />
                </Link>
              </>
            ) : (
              <div className="relative col-span-6 grid aspect-[5/4] place-items-center overflow-hidden rounded-3xl bg-gradient-to-br from-violet-soft via-white to-[#dff7fc]">
                <span className="absolute -left-10 -top-10 h-48 w-48 rounded-full bg-violet-brand/20 blur-3xl" aria-hidden="true" />
                <span className="absolute -bottom-10 -right-6 h-44 w-44 rounded-full bg-cyan/25 blur-3xl" aria-hidden="true" />
                <span className="absolute bottom-10 left-1/3 h-24 w-24 rounded-full bg-coral/20 blur-2xl" aria-hidden="true" />
                <div className="relative px-6 text-center">
                  <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-white text-violet shadow-[var(--shadow-card)]"><Icon name="sparkle" size={26} /></span>
                  <p className="display mt-4 text-3xl">Fresh styles, picked for you</p>
                  <p className="mt-1 text-sm text-muted">{latest ? "New arrivals will appear here." : "Products will appear here once the store is reachable."}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Collections */}
      <section className="container-x mt-6 sm:mt-10" aria-labelledby="collections-h">
        <Reveal>
          <div className="flex items-end justify-between gap-4">
            <h2 id="collections-h" className="display text-4xl sm:text-5xl">Shop by collection</h2>
            <Link href="/shop" className="hidden items-center gap-1 text-sm font-semibold sm:inline-flex">View all <Icon name="arrowRight" size={16} /></Link>
          </div>
        </Reveal>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {COLLECTIONS.map((c, i) => {
            const cover = covers[i]?.items[0];
            return (
              <Reveal key={c.href} delay={i * 90}>
                <Link href={c.href} className={`group relative block aspect-[4/3] overflow-hidden rounded-3xl bg-gradient-to-br ${c.tone} ring-1 ring-line sm:aspect-[16/10] md:aspect-[4/5]`}>
                  {!cover && <Icon name="sparkle" size={120} className="absolute right-6 top-6 text-violet/10" strokeWidth={1} />}
                  {cover && (
                    <div className="absolute inset-0">
                      <ProductImage src={cover.image_url} alt="" className="transition-transform duration-700 group-hover:scale-105" />
                      <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-transparent" />
                    </div>
                  )}
                  <div className={`absolute inset-x-0 bottom-0 flex items-end justify-between p-6 ${cover ? "text-white" : "text-ink"}`}>
                    <span className="display text-5xl">{c.label}</span>
                    <span className="grid h-12 w-12 place-items-center rounded-full bg-white text-ink transition-transform group-hover:translate-x-1"><Icon name="arrowUpRight" /></span>
                  </div>
                </Link>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* New arrivals */}
      {latest === null && (
        <section className="container-x mt-20 sm:mt-28" aria-live="polite">
          <ErrorState
            compact
            network
            title="The catalogue isn’t loading"
            message="We couldn’t fetch the latest products from the store service."
          />
        </section>
      )}
      {featured.length > 0 && (
        <section className="container-x mt-20 sm:mt-28" aria-labelledby="new-h">
          <Reveal>
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="eyebrow">Just landed</p>
                <h2 id="new-h" className="display mt-2 text-4xl sm:text-5xl">New arrivals</h2>
              </div>
              <Link href="/shop?sort=newest" className="inline-flex items-center gap-1 text-sm font-semibold">See all <Icon name="arrowRight" size={16} /></Link>
            </div>
          </Reveal>
          <Reveal className="mt-8">
            <div className="grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-4">
              {featured.map((p) => <ProductCard key={p.product_id} product={p} />)}
            </div>
          </Reveal>
        </section>
      )}

      {/* AI stylist banner */}
      <section className="container-x mt-20 sm:mt-28">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] bg-ink px-6 py-14 text-white sm:px-14 sm:py-20">
            <div className="absolute -right-20 -top-24 h-80 w-80 rounded-full bg-violet-brand/50 blur-[90px]" aria-hidden="true" />
            <div className="absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-cyan/25 blur-[100px]" aria-hidden="true" />
            <div className="relative max-w-2xl">
              <p className="eyebrow inline-flex items-center gap-2 !text-white/70"><Icon name="sparkle" size={14} className="text-cyan" /> Meet your stylist</p>
              <h2 className="display mt-4 text-5xl sm:text-6xl">“Something breathable for a summer wedding.”</h2>
              <p className="mt-5 max-w-lg text-lg text-white/70">Ask in English, Hindi or Hinglish. The stylist searches our catalogue by meaning — not just keywords — and explains why each piece works.</p>
              <Link href="/ai" className="btn btn-light mt-8 !min-h-14 px-8 text-base">Try the AI stylist <Icon name="arrowRight" size={18} /></Link>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Promises */}
      <section className="container-x mt-20 sm:mt-28" aria-label="Why DressSync">
        <div className="grid gap-4 sm:grid-cols-3">
          {PROMISES.map((p, i) => (
            <Reveal key={p.title} delay={i * 80}>
              <div className="card h-full p-6">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-violet-soft text-violet"><Icon name={p.icon} /></span>
                <h3 className="mt-5 text-lg font-semibold">{p.title}</h3>
                <p className="mt-1.5 text-sm text-muted">{p.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Sellers */}
      <section className="container-x mt-20 sm:mt-28">
        <Reveal>
          <div className="flex flex-col items-start justify-between gap-6 rounded-[2rem] border border-line bg-white p-8 sm:flex-row sm:items-center sm:p-12">
            <div>
              <p className="eyebrow">For brands & boutiques</p>
              <h2 className="display mt-2 text-4xl sm:text-5xl">Sell on DressSync</h2>
              <p className="mt-3 max-w-lg text-muted">List your products, manage stock and get discovered by shoppers through AI-powered search.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/seller/register" className="btn btn-primary">Register your store</Link>
              <Link href="/seller/login" className="btn btn-outline">Seller sign in</Link>
            </div>
          </div>
        </Reveal>
      </section>
    </SiteLayout>
  );
}
