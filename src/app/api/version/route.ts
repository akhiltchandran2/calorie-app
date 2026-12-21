import { connection } from "next/server";

// Reports which deploy is live, so an open app can tell it is out of date.
export async function GET() {
  await connection(); // evaluate per request, never prerender
  return Response.json(
    { version: process.env.NEXT_PUBLIC_BUILD_ID ?? "dev" },
    { headers: { "cache-control": "no-store" } },
  );
}
