import { CODE_TTL, checkAuthorize, noStore, seal, unseal, userFromBearer, type AuthorizeParams } from "@/lib/oauth";

// Backs the consent page at /oauth/authorize.
//   { intent: "check", params }  -> is the request valid, who is asking
//   { intent: "deny", params }   -> where to send Claude back with access_denied
//   { intent: "approve", params, approval? } with the app session as Bearer,
//     or an approval code from the app -> where to send Claude back with a code
export async function POST(req: Request) {
  let body: { intent?: string; params?: Partial<AuthorizeParams>; approval?: string };
  try {
    body = await req.json();
  } catch {
    return reply({ error: "Invalid request" }, 400);
  }
  const check = await checkAuthorize(body.params ?? {});
  if (!check.ok) return reply({ error: check.error, redirect: check.redirect }, 400);
  const { client, params } = check;

  if (body.intent === "check") return reply({ client_name: client.name });

  const back = new URL(params.redirect_uri);
  if (params.state) back.searchParams.set("state", params.state);
  back.searchParams.set("iss", new URL(req.url).origin);

  if (body.intent === "deny") {
    back.searchParams.set("error", "access_denied");
    back.searchParams.set("error_description", "You didn't allow access.");
    return reply({ redirect: back.toString() });
  }
  if (body.intent !== "approve") return reply({ error: "Invalid request" }, 400);

  let user: { sub: string; email: string; gen: number } | null = null;
  if (body.approval) {
    const approval = await unseal(body.approval.trim(), "approval");
    if (!approval) return reply({ error: "That approval code is wrong or expired. Get a new one in the app." }, 401);
    user = approval;
  } else {
    const signedIn = await userFromBearer(req);
    if (signedIn) user = { sub: signedIn.id, email: signedIn.email, gen: signedIn.gen };
  }
  if (!user) return reply({ error: "Sign in or paste an approval code first." }, 401);

  const code = await seal({
    t: "code",
    sub: user.sub,
    email: user.email,
    gen: user.gen,
    cid: params.client_id,
    ru: params.redirect_uri,
    cc: params.code_challenge,
    exp: Math.floor(Date.now() / 1000) + CODE_TTL,
  });
  back.searchParams.set("code", code);
  return reply({ redirect: back.toString() });
}

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });
