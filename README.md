# 🍳 Recipe Manager

A clean, mobile-friendly recipe manager built with **React + TypeScript + Vite + Tailwind CSS**. Browse a filterable recipe library, build an aggregated grocery list, and cook with a focused step-by-step view complete with countdown timers. Upload a recipe PDF and **Google Gemini's free tier** extracts it into structured data automatically — or add recipes by hand (with an optional "paste & parse" helper).

## Features

- **Repository** — searchable, filterable recipe library with responsive cards and a full recipe-detail modal.
- **Shopping** — grocery checklist grouped by category, with quantities auto-combined across recipes, source tags, a servings multiplier (1×/2×/3×), and a `12 items · 4 remaining` count badge. Remove an individual recipe's ingredients any time from the "From N recipes" chips.
- **Cook** — two-pane cooking view (ingredients + steps) with checkable items, a servings rescaler, per-step countdown timers (progress ring + audible alert), and a one-tap **Mark cooked** button that logs to your journal. Adding a recipe to the shopping list also queues it here.
- **Journal** — a cooking log: record the date you made each recipe, give it a star rating, and jot notes for next time. Add, edit, and delete entries; see your total cooks and average rating.
- **PDF extraction (free)** — upload a recipe PDF and it's sent to **Google Gemini** (`gemini-2.5-flash`, free tier) to be extracted into structured JSON. A single PDF can hold **one recipe or many** (e.g. a full cookbook) — every recipe found is extracted and added as its own card. **Long PDFs work too:** the app splits them into ~10-page sections in the browser (so each request's JSON output stays under the token budget), extracts each, and merges the results — showing "Reading section 3 of 12…" as it goes. If one section can't be read, it's skipped and reported rather than failing the whole import.
- **Manual entry** — an "Add manually" form lets you type in a recipe with add/remove ingredient and step rows. It also has a **"paste & parse"** box: paste a recipe copied from anywhere and Gemini fills in the fields for you to review and save. The form works fully by hand if you'd rather not use AI at all.
- **Offline-friendly** — all data lives in `localStorage` and a service worker caches the app shell, so your grocery list survives a refresh and a flaky in-store signal.
- **Mobile-first** — responsive down to 375px, 44px+ tap targets, no hover-only interactions.

## Local development

> Requires **Node.js 18+**.

```bash
cd recipe-manager
npm install

# Add your FREE Gemini API key for PDF extraction & paste-and-parse
cp .env.example .env.local
# then edit .env.local and set GEMINI_API_KEY (server-only, no VITE_ prefix)
# (get a key at https://aistudio.google.com/apikey)

npm run dev
```

Open the printed `http://localhost:5173`. The app seeds 2–3 sample recipes on first load, so every section is demonstrable immediately.

> **PDF/paste extraction runs through a serverless function (`/api/extract`)**, which plain `npm run dev` (Vite only) does not serve. To exercise extraction locally, run `vercel dev` instead (it serves both the app and the `/api` function and loads `GEMINI_API_KEY` from `.env.local`). Manual recipe entry needs no key or server.

### Available scripts

| Command           | What it does                          |
| ----------------- | ------------------------------------- |
| `npm run dev`     | Start the Vite dev server             |
| `npm run build`   | Type-check and build to `dist/`       |
| `npm run preview` | Preview the production build locally   |

## Deploying to Vercel

### 1. Push to a GitHub repo

```bash
cd recipe-manager
git init
git add .
git commit -m "Initial commit: Recipe Manager"
git branch -M main
git remote add origin https://github.com/<your-username>/recipe-manager.git
git push -u origin main
```

### 2. Connect to Vercel and set the environment variable

1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
2. Vercel auto-detects Vite — leave the defaults:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Root Directory:** `recipe-manager` (set this if the repo root is the parent folder)
3. Under **Settings → Environment Variables**, add (apply each to **Production**, **Preview**, **Development**):
   - **`GEMINI_API_KEY`** (⚠️ **no** `VITE_` prefix — this keeps it server-only): your free Gemini key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
   - **`VITE_SUPABASE_URL`** and **`VITE_SUPABASE_ANON_KEY`** (see Cloud sync below). These are client-side and safe to expose; the `/api/extract` function also uses them to verify each caller's sign-in.

### 3. Deploy

Click **Deploy**. When it finishes, your app is live at a public Vercel URL (e.g. `https://recipe-manager-xyz.vercel.app`) accessible from any device — phone, tablet, or desktop.

The included `vercel.json` rewrites all routes **except `/api/*`** to `index.html`, so client-side navigation works on refresh while the serverless function stays reachable.

## 🔒 How the API key is protected

The Gemini key is **never in the browser bundle.** Instead:

- **`api/extract.ts`** is a [Vercel Serverless Function](https://vercel.com/docs/functions) that holds the key server-side (`process.env.GEMINI_API_KEY`) and forwards requests to Gemini.
- It **requires a valid Supabase session**: the browser sends the signed-in user's access token in the `Authorization` header, and the function verifies it with Supabase before calling Gemini. So **only signed-in users of this app can spend the Gemini quota** — not the whole internet, even though the site is public.
- `src/lib/extraction.ts` calls `/api/extract` (with the token); it no longer talks to Gemini directly and holds no key.

This means the static site can stay public (no per-site password needed) while the only secret lives on the server and the only people who can use it are your users. Because PDF/paste extraction now needs a session, users **must be signed in** to import recipes.

> ⚠️ **Never** reintroduce a `VITE_`-prefixed key. Vite inlines any `VITE_*` variable into the public client JS — that is exactly how the original key was harvested.

## Cloud sync (optional, free) — sign in to sync across devices

By default the app stores everything in your browser's `localStorage` (per-device). Enable optional **cloud sync** so your recipes, shopping list, and cooking journal follow you to any device you sign in to. It's built on [Supabase](https://supabase.com)'s free tier. If you skip this, the app simply runs local-only and the account button doesn't appear.

**One-time setup:**

1. Create a free project at [supabase.com](https://supabase.com) → **New project** (pick any name/password; remember the region).
2. In the project, open **SQL Editor → New query**, paste the contents of [`supabase-schema.sql`](supabase-schema.sql), and click **Run**. (Creates one `app_state` table with row-level security so each user only sees their own data.)
3. *(Recommended for instant signups)* **Authentication → Sign In / Providers → Email** → turn **off** "Confirm email" so creating an account logs you straight in. (Leave it on if you prefer email verification.)
4. Open **Project Settings → API** and copy two values:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon / public key** → `VITE_SUPABASE_ANON_KEY` (this key is safe to expose publicly — row-level security protects the data)
5. Add both as environment variables — in `.env.local` for local dev, and in **Vercel → Settings → Environment Variables** for the live site — then **redeploy** (Vercel only rebuilds with new env vars on a fresh deploy).

Once set, an account icon appears in the top-right. Create an account, and your data is saved to the cloud and restored on any device you sign in to. (Sync uses last-write-wins; editing on two devices at the exact same time can overwrite — fine for normal single-user use.)

## Tech stack

- [Vite](https://vitejs.dev/) + [React 18](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Google Gemini API](https://ai.google.dev/) (free tier) for PDF & text recipe extraction
- [Supabase](https://supabase.com/) (free tier) for optional accounts + cross-device cloud sync
- `localStorage` + a service worker for persistence and offline support

## Project structure

```
recipe-manager/
├─ public/
│  ├─ sw.js                 # offline service worker (app-shell cache)
│  ├─ manifest.webmanifest
│  └─ favicon.svg
├─ src/
│  ├─ components/
│  │  ├─ repository/        # Repository, RecipeCard, RecipeDetailModal, PdfUpload, AddRecipeModal, Thumbnail
│  │  ├─ shopping/          # Shopping list
│  │  ├─ cook/              # Cook view + Timer
│  │  ├─ journal/           # Cooking journal + CookLogModal + StarRating
│  │  ├─ ui/                # Spinner, Toaster, icons
│  │  └─ NavBar.tsx
│  ├─ context/AppContext.tsx  # global state + localStorage persistence
│  ├─ data/                   # seed recipes + storage helpers
│  ├─ lib/                    # extraction.ts (Gemini client) + utilities
│  ├─ types.ts
│  ├─ App.tsx
│  └─ main.tsx
├─ vercel.json              # SPA routing
└─ .env.example
```
