# Snap & Track

Photo-based calorie and macro tracker. Take a photo, review the estimate, log it.
Manual entry is supported for exact values.

Stack: Next.js 16 (PWA), Supabase (Postgres, Auth, Storage), Gemini vision API, Vercel.

## One-time setup

1. **Supabase**
   - Create a free project at supabase.com.
   - Open **SQL Editor**, paste `supabase/schema.sql`, run it.
   - **Authentication > URL Configuration**: set Site URL to `http://localhost:3100` for now (add your Vercel URL later).
   - **Project Settings > API Keys**: copy the **Publishable key** (`sb_publishable_...`). Never use the secret key here.
   - Project URL: `https://<project-ref>.supabase.co`. The ref is the ID in the dashboard address (`supabase.com/dashboard/project/<project-ref>`), also shown under **Project Settings > General**.
2. **Gemini**: at aistudio.google.com, click **Get API key** and create one (free tier, no card needed).
3. **Local env**: copy `.env.example` to `.env.local` and fill in the values. `USDA_API_KEY` is optional: it adds USDA matches to the food name suggestions (free key at fdc.nal.usda.gov/api-key-signup). Without it, suggestions come from your past foods and the AI estimate.
4. Run:
   ```bash
   npm install
   npm run dev
   ```
5. Open the app, sign in with your email (magic link). This creates your account.
6. **Lock it down**: Supabase **Authentication > Sign In / Providers**, turn off **Allow new users to sign up**. Only your account can now sign in.

### Meal reminders

1. Generate Web Push keys with `npx web-push generate-vapid-keys`. Add the public key as `VAPID_PUBLIC_KEY` and the private key as `VAPID_PRIVATE_KEY` in local `.env.local` and Vercel. Set `VAPID_SUBJECT` to a contact such as `mailto:you@example.com`.
2. Add `SUPABASE_SECRET_KEY` from Supabase **Project Settings > API Keys** and a random `CRON_SECRET` to local `.env.local` and Vercel. These are server-only values; never prefix them with `NEXT_PUBLIC_`.
3. After running `supabase/migrations/002_features.sql`, enable the **pg_cron** and **pg_net** extensions, then run the reminder schedule SQL block at the end of that migration. Replace `YOUR-APP.vercel.app` and `YOUR_CRON_SECRET` in the block with your deployed URL and the same `CRON_SECRET` value.
4. On iPhone or iPad, open the deployed app in Safari and use **Share > Add to Home Screen** before enabling reminders. Android and desktop can enable them in a supported browser.

## Deploy (Vercel, free)

1. Push this folder to a private GitHub repo.
2. Import it in Vercel. Add the same three env vars.
3. Add the Vercel URL to Supabase **Authentication > URL Configuration** (Site URL and Redirect URLs).
4. Open the URL on your phone, then **Share > Add to Home Screen**. The camera works from the home-screen app.

## Widget feed

`GET /api/widget` returns a small public JSON summary for Home Screen widgets. No sign-in, key or id is needed, and CORS is open, so anyone who knows the URL can read it.

```json
{ "date": "2026-12-16", "month": "2026-12", "kcal": 1450, "goalKcal": 2000, "remainingKcal": 550,
  "proteinG": 82, "goalProteinG": 120, "carbsG": 160, "goalCarbsG": 220, "fatG": 48, "goalFatG": 65,
  "dailyAverageKcal": 1890, "lastMonthAverageKcal": 1960, "daily": [1820, 2100, 1450], "lastMonthDaily": [1900, 2010],
  "updatedAt": "2026-12-16T07:30:00.000Z" }
```

`daily` and `lastMonthDaily` are calories eaten on each day (0 for a day with nothing logged). Averages count only days with something logged, like the app. The feed never contains meal names, foods, photos, notes, weight or Apple Health data.

It is saved in plain JSON to Cloudflare Workers KV (key `snap-track-widget.json`) whenever a meal is logged, changed or deleted, or the goals change: from the app, Claude, the Command Center and the Siri Shortcut. The GET serves the saved copy (cached for 60 seconds). Set `CF_ACCOUNT_ID`, `CF_KV_NAMESPACE_ID` and `CF_API_TOKEN` (Workers KV Storage: Edit) in Vercel. Only the server holds the token, so only the app can write.

## Security model

- Row Level Security on every table and on the photo bucket: rows and photos are readable only by their owner.
- `GEMINI_API_KEY` lives only on the server (`/api/analyze`). That route rejects requests without a valid Supabase session.
- Photos are stored in a private bucket under `<user id>/`.

## Cost

The vision model is set in `src/app/api/analyze/route.ts` (`MODEL`).
It uses `gemini-3.5-flash-lite` on the Gemini API free tier: $0, with daily rate limits.
On the free tier, Google may use submitted photos and prompts to improve its products. Enabling billing on the key moves it to the paid tier, where data is not used for that.
