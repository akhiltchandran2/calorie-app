import {
  currentGen,
  issueTokens,
  newSession,
  noStore,
  pkceMatches,
  renewSession,
  unseal,
} from "@/lib/oauth";

// OAuth token endpoint (form-encoded, public clients with PKCE).
export async function POST(req: Request) {
  let form: URLSearchParams;
  try {
    const type = req.headers.get("content-type") ?? "";
    form = type.includes("application/json")
      ? new URLSearchParams((await req.json()) as Record<string, string>)
      : new URLSearchParams(await req.text());
  } catch {
    return fail("invalid_request", "Couldn't read the request.");
  }
  const grant = form.get("grant_type");

  if (grant === "authorization_code") {
    const code = await unseal(form.get("code"), "code");
    if (!code) return fail("invalid_grant", "The code is wrong or expired.");
    const clientId = form.get("client_id");
    if (clientId && clientId !== code.cid) return fail("invalid_grant", "The code was issued to another client.");
    if (form.get("redirect_uri") !== code.ru) return fail("invalid_grant", "redirect_uri doesn't match.");
    if (!(await pkceMatches(form.get("code_verifier") ?? "", code.cc)))
      return fail("invalid_grant", "code_verifier doesn't match.");
    if ((await currentGen(code.sub)) !== code.gen) return fail("invalid_grant", "Access was revoked.");
    try {
      const session = await newSession(code.email);
      if (session.user.id !== code.sub) return fail("invalid_grant", "Account mismatch.");
      return ok(await issueTokens(code, session, code.cid));
    } catch (e) {
      console.error("claude token: session failed", e);
      return fail("server_error", "Couldn't start a session.", 500);
    }
  }

  if (grant === "refresh_token") {
    const refresh = await unseal(form.get("refresh_token"), "rt");
    if (!refresh) return fail("invalid_grant", "The refresh token is wrong.");
    const clientId = form.get("client_id");
    if (clientId && clientId !== refresh.cid) return fail("invalid_grant", "The token was issued to another client.");
    if ((await currentGen(refresh.sub)) !== refresh.gen) return fail("invalid_grant", "Access was revoked.");
    const session = await renewSession(refresh.srt);
    if (!session || session.user.id !== refresh.sub) return fail("invalid_grant", "The session has ended. Connect again.");
    return ok(await issueTokens(refresh, session, refresh.cid));
  }

  return fail("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

const ok = (body: unknown) => Response.json(body, { headers: { ...noStore, pragma: "no-cache" } });
const fail = (error: string, description: string, status = 400) =>
  Response.json({ error, error_description: description }, { status, headers: noStore });
