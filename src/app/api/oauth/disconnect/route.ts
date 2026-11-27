import { noStore, revokeAll, userFromBearer } from "@/lib/oauth";

// Signs Claude out: every connector token and approval code made so far stops working.
export async function POST(req: Request) {
  const user = await userFromBearer(req);
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401, headers: noStore });
  try {
    await revokeAll(user.id);
  } catch (e) {
    console.error("claude disconnect failed", e);
    return Response.json({ error: "Couldn't disconnect Claude. Try again." }, { status: 500, headers: noStore });
  }
  return Response.json({ ok: true }, { headers: noStore });
}
