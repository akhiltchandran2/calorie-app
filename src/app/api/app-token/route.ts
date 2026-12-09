import { newAppToken, noStore, revokeAppTokens, userFromBearer } from "@/lib/oauth";

// Limited token for the user's Command Center app, which calls /api/mcp
// (the read tools plus log_saved_meal) from its server.
// POST makes a new token and revokes the previous one; DELETE revokes it.

export async function POST(req: Request) {
  const user = await userFromBearer(req);
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401, headers: noStore });
  try {
    return Response.json({ token: await newAppToken(user.id) }, { headers: noStore });
  } catch (e) {
    console.error("app token failed", e);
    return Response.json({ error: "Couldn't make a token. Try again." }, { status: 500, headers: noStore });
  }
}

export async function DELETE(req: Request) {
  const user = await userFromBearer(req);
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401, headers: noStore });
  try {
    await revokeAppTokens(user.id);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    console.error("app token revoke failed", e);
    return Response.json({ error: "Couldn't turn off access. Try again." }, { status: 500, headers: noStore });
  }
}
