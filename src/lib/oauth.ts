// Server-only OAuth 2.1 pieces for the Claude connector (import only from
// src/app). Nothing is stored: client ids, codes and tokens are sealed with
// AES-GCM under a key derived from SUPABASE_SECRET_KEY, so only this server
// can read or mint them.
//
// Each connection gets its own Supabase session (same trick as
// /api/auth/fork), carried inside the sealed tokens, so the connector reads
// and writes through Row Level Security like the app does. "Disconnect
// Claude" bumps a counter in the user's app_metadata; tokens made before
// that stop working.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const CODE_TTL = 5 * 60; // seconds
export const APPROVAL_TTL = 10 * 60;

type Sealed =
  | { t: "client"; redirect_uris: string[]; name: string }
  | { t: "approval"; sub: string; email: string; gen: number; exp: number }
  | {
      t: "code";
      sub: string;
      email: string;
      gen: number;
      cid: string;
      ru: string;
      cc: string;
      exp: number;
    }
  | { t: "at"; sub: string; gen: number; sat: string; exp: number }
  | { t: "rt"; sub: string; gen: number; srt: string; cid: string }
  // Long-lived, limited token for the user's own apps (Command Center): read tools plus log_saved_meal.
  | { t: "app"; sub: string; gen: number };

// --- Sealing -----------------------------------------------------------------

let keyPromise: Promise<CryptoKey> | null = null;
function sealKey() {
  keyPromise ??= (async () => {
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set");
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, [
      "deriveKey",
    ]);
    return crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: new TextEncoder().encode("snap-track"),
        info: new TextEncoder().encode("claude-connector-oauth-v1"),
      },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  })();
  return keyPromise;
}

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

export async function seal(value: Sealed): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(value));
  // The type is bound in as associated data, so one kind can't pass for another.
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(value.t) },
      await sealKey(),
      data,
    ),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64url(out);
}

// Opens a sealed value of the given type. Null if forged, the wrong type or expired.
export async function unseal<T extends Sealed["t"]>(
  token: string | null | undefined,
  type: T,
): Promise<Extract<Sealed, { t: T }> | null> {
  if (!token || token.length > 8000 || !/^[\w-]+$/.test(token)) return null;
  try {
    const raw = Buffer.from(token, "base64url");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: raw.subarray(0, 12), additionalData: new TextEncoder().encode(type) },
      await sealKey(),
      raw.subarray(12),
    );
    const value = JSON.parse(new TextDecoder().decode(plain)) as Sealed;
    if (value.t !== type) return null;
    if ("exp" in value && value.exp < Date.now() / 1000) return null;
    return value as Extract<Sealed, { t: T }>;
  } catch {
    return null;
  }
}

// --- Clients and redirects ---------------------------------------------------

// Only Claude may connect: its hosted callback (claude.ai, and claude.com
// which it may move to) and Claude Code's loopback callback on any port.
export function allowedRedirect(uri: string) {
  try {
    const u = new URL(uri);
    if (u.search || u.hash) return false;
    if (u.protocol === "https:" && (u.host === "claude.ai" || u.host === "claude.com"))
      return u.pathname === "/api/mcp/auth_callback";
    if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))
      return u.pathname === "/callback";
  } catch {}
  return false;
}

// Loopback redirects match with the port ignored (RFC 8252); others exactly.
export function redirectMatches(registered: string[], uri: string) {
  if (!allowedRedirect(uri)) return false;
  const u = new URL(uri);
  return registered.some((r) => {
    if (r === uri) return true;
    const v = new URL(r);
    return u.protocol === "http:" && v.protocol === "http:" && v.hostname === u.hostname && v.pathname === u.pathname;
  });
}

export type AuthorizeParams = {
  response_type: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: string;
  state?: string;
};

// Checks an authorization request. Errors that happen before the redirect is
// trusted are shown on the page; later ones go back to Claude (RFC 6749 4.1.2.1).
export async function checkAuthorize(
  p: Partial<AuthorizeParams>,
): Promise<
  | { ok: true; client: Extract<Sealed, { t: "client" }>; params: AuthorizeParams }
  | { ok: false; error: string; redirect?: string }
> {
  const client = await unseal(p.client_id, "client");
  if (!client) return { ok: false, error: "This connection request isn't from a known client. Start again in Claude." };
  if (!p.redirect_uri || !redirectMatches(client.redirect_uris, p.redirect_uri))
    return { ok: false, error: "This connection request has an unexpected return address. Start again in Claude." };
  const back = (error: string, description: string) => {
    const url = new URL(p.redirect_uri!);
    url.searchParams.set("error", error);
    url.searchParams.set("error_description", description);
    if (p.state) url.searchParams.set("state", p.state);
    return { ok: false as const, error: description, redirect: url.toString() };
  };
  if (p.response_type !== "code") return back("unsupported_response_type", "Only response_type=code is supported.");
  if (p.code_challenge_method !== "S256" || !/^[\w-]{43,128}$/.test(p.code_challenge ?? ""))
    return back("invalid_request", "PKCE with S256 is required.");
  return { ok: true, client, params: p as AuthorizeParams };
}

export async function pkceMatches(verifier: string, challenge: string) {
  if (!/^[\w.~-]{43,128}$/.test(verifier)) return false;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  return b64url(hash) === challenge;
}

// --- Supabase ------------------------------------------------------------------

const noPersist = { auth: { persistSession: false, autoRefreshToken: false } };

export function admin() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createClient(SUPABASE_URL, key, noPersist);
}

// A client that acts as the user (Row Level Security applies).
export function asUser(accessToken: string): SupabaseClient {
  return createClient(SUPABASE_URL, PUBLISHABLE_KEY, {
    ...noPersist,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

// The signed-in app user behind a Supabase access token, or null.
export async function userFromBearer(req: Request) {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user?.email) return null;
  return { id: data.user.id, email: data.user.email, gen: genOf(data.user.app_metadata) };
}

const genOf = (meta: Record<string, unknown> | undefined) => Number(meta?.claude_gen ?? 0) || 0;

// The current connector generation; tokens from older generations are revoked.
export async function currentGen(userId: string) {
  const { data, error } = await admin().auth.admin.getUserById(userId);
  if (error || !data.user) return null;
  return genOf(data.user.app_metadata);
}

// App tokens have their own counter, so disconnecting Claude doesn't sign
// out the Command Center, and vice versa. Making a new token revokes the old.
const appGenOf = (meta: Record<string, unknown> | undefined) => Number(meta?.app_gen ?? 0) || 0;

async function bumpAppGen(userId: string) {
  const db = admin();
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data.user) throw error ?? new Error("No such user");
  const gen = appGenOf(data.user.app_metadata) + 1;
  const { error: updateError } = await db.auth.admin.updateUserById(userId, {
    app_metadata: { ...data.user.app_metadata, app_gen: gen },
  });
  if (updateError) throw updateError;
  return gen;
}
export async function newAppToken(userId: string) {
  return seal({ t: "app", sub: userId, gen: await bumpAppGen(userId) });
}
export async function revokeAppTokens(userId: string) {
  await bumpAppGen(userId);
}
// The email of an app token's user, or null if the token was revoked.
export async function appTokenUser(token: { sub: string; gen: number }) {
  const { data, error } = await admin().auth.admin.getUserById(token.sub);
  if (error || !data.user?.email || appGenOf(data.user.app_metadata) !== token.gen) return null;
  return data.user.email;
}

export async function revokeAll(userId: string) {
  const db = admin();
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data.user) throw error ?? new Error("No such user");
  const { error: updateError } = await db.auth.admin.updateUserById(userId, {
    app_metadata: { ...data.user.app_metadata, claude_gen: genOf(data.user.app_metadata) + 1 },
  });
  if (updateError) throw updateError;
}

// A brand-new Supabase session for the user, separate from their devices'.
export async function newSession(email: string) {
  const { data, error } = await admin().auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) throw error ?? new Error("Couldn't start a session");
  const { data: verified, error: verifyError } = await createClient(
    SUPABASE_URL,
    PUBLISHABLE_KEY,
    noPersist,
  ).auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  if (verifyError || !verified.session) throw verifyError ?? new Error("Couldn't start a session");
  return verified.session;
}

export async function renewSession(refreshToken: string) {
  const { data, error } = await createClient(SUPABASE_URL, PUBLISHABLE_KEY, noPersist).auth.refreshSession({
    refresh_token: refreshToken,
  });
  if (error || !data.session) return null;
  return data.session;
}

// Access and refresh tokens wrapping a Supabase session.
export async function issueTokens(
  user: { sub: string; gen: number },
  session: { access_token: string; refresh_token: string; expires_at?: number },
  clientId: string,
) {
  const now = Math.floor(Date.now() / 1000);
  // Expire a minute before the Supabase token inside does.
  const exp = Math.max(now + 60, (session.expires_at ?? now + 3600) - 60);
  return {
    access_token: await seal({ t: "at", sub: user.sub, gen: user.gen, sat: session.access_token, exp }),
    token_type: "Bearer",
    expires_in: exp - now,
    refresh_token: await seal({
      t: "rt",
      sub: user.sub,
      gen: user.gen,
      srt: session.refresh_token,
      cid: clientId,
    }),
    scope: SCOPE,
  };
}

export const SCOPE = "meals";

// --- URLs ----------------------------------------------------------------------

// The public origin, from the proxy's headers: behind Cloud Run, req.url names the
// server's own bind address (0.0.0.0:8080), not the address people use.
export const origin = (req: Request) => {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim() || req.headers.get("host") || url.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() || url.protocol.replace(":", "");
  return `${proto}://${host}`;
};
export const mcpUrl = (req: Request) => `${origin(req)}/api/mcp`;
export const resourceMetadataUrl = (req: Request) =>
  `${origin(req)}/.well-known/oauth-protected-resource/api/mcp`;

export const noStore = { "cache-control": "no-store" };
