"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icons";
import ProductImage from "@/components/ProductImage";
import SiteLayout from "@/components/SiteLayout";
import { Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { productHref } from "@/lib/products";

type AssistantProduct = {
  product_id: string;
  product_name: string;
  image_url?: string | null;
  category?: string | null;
  colour?: string | null;
  price?: number | null;
  brand?: string | null;
  in_stock?: boolean;
};

type Message =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; text: string; products?: AssistantProduct[]; error?: { retry: string; network: boolean } };

const LANGUAGES = [
  { value: "auto", label: "Auto" },
  { value: "en", label: "English" },
  { value: "hi", label: "हिंदी" },
];

const OCCASIONS = ["Everyday", "College", "Office", "Party", "Wedding", "Travel"];

const SUGGESTIONS = [
  "A comfortable outfit for a summer office day",
  "Something festive for a family function",
  "Casual weekend look under ₹2,000",
  "Gift ideas for a friend who loves minimal style",
];

const WELCOME: Message = {
  id: 0,
  role: "assistant",
  text: "Hi, I’m your DressSync stylist. Tell me what you’re looking for — an occasion, a vibe, a budget — and I’ll pick pieces from our catalogue.",
};

export default function AIPage() {
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [language, setLanguage] = useState("auto");
  const [occasion, setOccasion] = useState("");
  const [budget, setBudget] = useState("");
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  async function send(text: string, { echo = true }: { echo?: boolean } = {}) {
    const question = text.trim();
    if (!question || loading) return;

    const details = [occasion && `Occasion: ${occasion}.`, budget && `Budget: ₹${budget}.`].filter(Boolean).join(" ");
    const query = details ? `${question} ${details}` : question;

    if (echo) setMessages((m) => [...m, { id: nextId.current++, role: "user", text: question }]);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, limit: 5, language }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = result?.detail;
        throw new Error(typeof detail === "string" ? detail : "The stylist could not process this request.");
      }
      const payload = (result?.data ?? result) as { answer?: string; products?: AssistantProduct[] };
      if (!payload.answer?.trim()) throw new Error("The stylist returned no answer. Please try again.");
      setMessages((m) => [...m, { id: nextId.current++, role: "assistant", text: payload.answer!, products: Array.isArray(payload.products) ? payload.products : [] }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to reach the stylist right now.";
      const network = error instanceof TypeError || (error instanceof ApiError && error.code === "NETWORK") || /could not connect|unable to reach/i.test(message);
      setMessages((m) => [...m, { id: nextId.current++, role: "assistant", text: message, error: { retry: question, network } }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SiteLayout footer={false}>
      <div className="relative overflow-hidden bg-ink text-white">
        <div className="absolute -left-20 -top-24 h-72 w-72 rounded-full bg-violet-brand/40 blur-[100px]" aria-hidden="true" />
        <div className="absolute -right-16 top-0 h-64 w-64 rounded-full bg-cyan/25 blur-[100px]" aria-hidden="true" />
        <div className="container-x relative py-12 sm:py-16">
          <p className="eyebrow inline-flex items-center gap-2 !text-white/70"><Icon name="sparkle" size={14} className="text-cyan" /> AI Stylist</p>
          <h1 className="display mt-3 max-w-2xl text-5xl sm:text-6xl">Tell us the occasion. We’ll do the styling.</h1>
        </div>
      </div>

      <div className="container-x grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section aria-label="Conversation" className="flex min-h-[60dvh] flex-col">
          <div className="flex-1 space-y-6" aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex gap-3"}>
                {m.role === "assistant" && (
                  <span className="ai-gradient grid h-9 w-9 shrink-0 place-items-center rounded-full text-white"><Icon name="sparkle" size={18} /></span>
                )}
                <div className={m.role === "user" ? "max-w-[85%] rounded-3xl rounded-br-md bg-ink px-5 py-3 text-white" : "min-w-0 max-w-full flex-1"}>
                  {m.role === "assistant" && m.error ? (
                    <div role="alert" className="rounded-3xl rounded-tl-md border border-danger/20 bg-white px-5 py-4">
                      <p className="flex items-center gap-2 font-semibold text-danger"><Icon name="alert" size={18} /> {m.error.network ? "The stylist is offline right now" : "The stylist couldn’t answer"}</p>
                      <p className="mt-1.5 text-sm text-ink-soft">{m.text}</p>
                      <button type="button" disabled={loading} onClick={() => void send(m.error!.retry, { echo: false })} className="btn btn-outline btn-sm mt-4"><Icon name="refresh" size={14} /> Try again</button>
                    </div>
                  ) : (
                    <p className={m.role === "assistant" ? "whitespace-pre-line rounded-3xl rounded-tl-md bg-white px-5 py-4 shadow-[var(--shadow-card)]" : "whitespace-pre-line"}>{m.text}</p>
                  )}
                  {m.role === "assistant" && !!m.products?.length && (
                    <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                      {m.products.map((p) => (
                        <li key={p.product_id}>
                          <Link href={productHref(p.product_id)} className="group block">
                            <div className="aspect-[3/4] overflow-hidden rounded-xl bg-mist"><ProductImage src={p.image_url} alt={p.product_name} className="transition-transform duration-500 group-hover:scale-105" /></div>
                            <p className="mt-2 line-clamp-2 text-sm font-medium group-hover:text-violet">{p.product_name}</p>
                            <p className="text-xs text-muted">{[p.colour, p.category].filter(Boolean).join(" · ")}</p>
                            {p.price != null && <p className="mt-0.5 text-sm font-semibold">{formatINR(p.price)}</p>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-3 text-sm text-muted" role="status">
                <span className="ai-gradient grid h-9 w-9 place-items-center rounded-full text-white"><Spinner className="h-4 w-4" /></span>
                Styling your look…
              </div>
            )}
            <div ref={endRef} />
          </div>

          {messages.length === 1 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => <button key={s} type="button" className="chip" onClick={() => send(s)}>{s}</button>)}
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="sticky bottom-3 mt-8 flex items-end gap-2 rounded-3xl border border-line bg-white p-2 shadow-[var(--shadow-pop)]">
            <label htmlFor="ai-input" className="sr-only">Describe what you’re looking for</label>
            <textarea
              id="ai-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }}
              rows={1}
              maxLength={320}
              placeholder="e.g. a breathable shirt for a summer wedding"
              className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 outline-none placeholder:text-muted"
            />
            <button type="submit" disabled={loading || !input.trim()} aria-label="Send" className="btn btn-primary !min-h-11 !w-11 !px-0"><Icon name="send" size={18} /></button>
          </form>
        </section>

        <aside className="space-y-5 lg:sticky lg:top-28 lg:self-start" aria-label="Preferences">
          <div className="card p-5">
            <h2 className="text-sm font-semibold">Occasion</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {OCCASIONS.map((o) => <button key={o} type="button" className="chip" aria-pressed={occasion === o} onClick={() => setOccasion(occasion === o ? "" : o)}>{o}</button>)}
            </div>
            <label htmlFor="ai-budget" className="mt-5 block text-sm font-semibold">Budget (₹)</label>
            <input id="ai-budget" type="number" min={0} max={10000000} inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Optional" className="field mt-2" />
            <label htmlFor="ai-lang" className="mt-5 block text-sm font-semibold">Language</label>
            <div className="mt-2 flex gap-2" role="group" aria-label="Language">
              {LANGUAGES.map((l) => <button key={l.value} type="button" id={l.value === "auto" ? "ai-lang" : undefined} className="chip" aria-pressed={language === l.value} onClick={() => setLanguage(l.value)}>{l.label}</button>)}
            </div>
          </div>
          <p className="px-1 text-xs leading-relaxed text-muted">Suggestions come from products currently in our catalogue. The stylist can make mistakes — always check size, colour and price on the product page.</p>
        </aside>
      </div>
    </SiteLayout>
  );
}
