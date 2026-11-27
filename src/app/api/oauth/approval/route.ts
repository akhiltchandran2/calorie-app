import { APPROVAL_TTL, noStore, seal, userFromBearer } from "@/lib/oauth";

// A short-lived approval code, made in the signed-in app, for approving a
// Claude connection in a browser that isn't signed in (like Claude's sign-in sheet).
export async function POST(req: Request) {
  const user = await userFromBearer(req);
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401, headers: noStore });
  const code = await seal({
    t: "approval",
    sub: user.id,
    email: user.email,
    gen: user.gen,
    exp: Math.floor(Date.now() / 1000) + APPROVAL_TTL,
  });
  return Response.json({ code, expires_in: APPROVAL_TTL }, { headers: noStore });
}
