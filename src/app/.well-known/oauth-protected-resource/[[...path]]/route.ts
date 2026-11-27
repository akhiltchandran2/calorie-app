import { SCOPE, mcpUrl, origin } from "@/lib/oauth";

// RFC 9728 protected resource metadata for the Claude connector at /api/mcp.
export function GET(req: Request) {
  return Response.json(
    {
      resource: mcpUrl(req),
      authorization_servers: [origin(req)],
      scopes_supported: [SCOPE],
      bearer_methods_supported: ["header"],
      resource_name: "Snap & Track",
    },
    { headers: { "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } },
  );
}
