import { allowedRedirect, noStore, seal } from "@/lib/oauth";

// RFC 7591 dynamic client registration. Nothing is stored: the client id is
// the sealed registration. Only Claude's callback addresses are accepted.
export async function POST(req: Request) {
  let body: { redirect_uris?: unknown; client_name?: unknown };
  try {
    body = await req.json();
  } catch {
    return error("invalid_client_metadata", "Body must be JSON.");
  }
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 10 || !uris.every((u) => typeof u === "string" && allowedRedirect(u)))
    return error("invalid_redirect_uri", "Only Claude's callback addresses can connect to Snap & Track.");
  const name = typeof body.client_name === "string" ? body.client_name.slice(0, 80) : "Claude";
  const client_id = await seal({ t: "client", redirect_uris: uris as string[], name });
  return Response.json(
    {
      client_id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    { status: 201, headers: noStore },
  );
}

const error = (code: string, description: string) =>
  Response.json({ error: code, error_description: description }, { status: 400, headers: noStore });
