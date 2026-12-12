# DressSync frontend

Next.js 16 · React 19 · Tailwind CSS 4. See the root README for setup.

- `lib/api.ts` — the only place that talks to the API (auth header, token refresh, error normalisation)
- `lib/auth.ts` — session storage (`dresssync_*` keys)
- `lib/store.ts` — cart & wishlist (guest → localStorage; signed-in → synced to the API)
- `app/globals.css` — design tokens (colours from the official logo, Outfit + Instrument Serif)
- `components/` — shared UI; `app/` — routes
