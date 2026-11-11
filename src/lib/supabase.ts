import { createBrowserClient } from "@supabase/ssr";

// Browser client. The publishable key is public by design; Row Level Security in
// supabase/schema.sql is what keeps each user's rows private.
export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);
