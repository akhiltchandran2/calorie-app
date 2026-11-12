import { connection } from "next/server";
import { vapidPublicKey } from "@/lib/vapid";

// The public half of the push key pair. Safe to share: it lets a browser
// subscribe, but cannot send notifications.
export async function GET() {
  await connection(); // read env per request, never at build time
  const key = vapidPublicKey();
  return Response.json({ key: key ?? null }, { headers: { "cache-control": "no-store" } });
}
