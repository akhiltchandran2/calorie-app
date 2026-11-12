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

## Deploy (Vercel, free)

1. Push this folder to a private GitHub repo.
2. Import it in Vercel. Add the same three env vars.
3. Add the Vercel URL to Supabase **Authentication > URL Configuration** (Site URL and Redirect URLs).
4. Open the URL on your phone, then **Share > Add to Home Screen**. The camera works from the home-screen app.

## Security model

- Row Level Security on every table and on the photo bucket: rows and photos are readable only by their owner.
- `GEMINI_API_KEY` lives only on the server (`/api/analyze`). That route rejects requests without a valid Supabase session.
- Photos are stored in a private bucket under `<user id>/`.

## Cost

The vision model is set in `src/app/api/analyze/route.ts` (`MODEL`).
It uses `gemini-3.5-flash-lite` on the Gemini API free tier: $0, with daily rate limits.
On the free tier, Google may use submitted photos and prompts to improve its products. Enabling billing on the key moves it to the paid tier, where data is not used for that.
