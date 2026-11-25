import { createClient } from "@supabase/supabase-js";

// Gives the caller a brand-new session for the same account.
//
// iOS copies the signed-in session into every Home Screen app added for this
// site, so two apps can share one refresh token. When one renews it, Supabase
// sees the other app reuse a spent token and signs it out. Each Home Screen
// app calls this on launch and swaps the copied session for its own.
//
// The caller proves who it is with a valid access token, which already allows
// renewing that session, so this grants nothing new. No email is sent.
export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return Response.json({ error: "Not configured" }, { status: 503 });
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "Not signed in" }, { status: 401 });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  const email = auth.user?.email;
  if (authError || !email) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return Response.json({ error: "Couldn't refresh the session" }, { status: 500 });
  return Response.json({ token_hash: tokenHash }, { headers: { "cache-control": "no-store" } });
}
