// VAPID public key, read on the server at request time (not baked into the
// build), so adding it in Vercel works without a rebuild. The old
// NEXT_PUBLIC_ name is still accepted; the bracket lookup stops Next.js from
// inlining it at build time.
export function vapidPublicKey(): string | undefined {
  return process.env.VAPID_PUBLIC_KEY || process.env["NEXT_PUBLIC_" + "VAPID_PUBLIC_KEY"] || undefined;
}
