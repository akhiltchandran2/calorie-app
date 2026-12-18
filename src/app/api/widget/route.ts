import { connection } from "next/server";
import { asUser, userFromBearer } from "@/lib/oauth";
import { WIDGET_CORS, loadWidget, refreshWidget, widgetConfigured } from "@/lib/widget";

// Public, read-only widget feed (src/lib/widget.ts). GET needs no sign-in, key or id.
// POST refreshes it for the signed-in user; the app calls it after each change to meals or goals.

export async function GET() {
  await connection(); // evaluate per request, never prerender
  let saved: string | null;
  try {
    saved = await loadWidget();
  } catch (e) {
    console.error("widget read failed", e);
    return Response.json({ error: "Widget feed unavailable" }, { status: 503, headers: { ...WIDGET_CORS, "cache-control": "no-store" } });
  }
  if (saved === null) {
    return Response.json({ error: "No data yet" }, { status: 404, headers: { ...WIDGET_CORS, "cache-control": "no-store" } });
  }
  return new Response(saved, {
    headers: { ...WIDGET_CORS, "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60, s-maxage=60" },
  });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: WIDGET_CORS });
}

export async function POST(req: Request) {
  const user = await userFromBearer(req);
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401, headers: { "cache-control": "no-store" } });
  if (!widgetConfigured()) return Response.json({ ok: false }, { headers: { "cache-control": "no-store" } });
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")![1];
  const ok = await refreshWidget(asUser(token));
  return Response.json({ ok }, { status: ok ? 200 : 502, headers: { "cache-control": "no-store" } });
}
