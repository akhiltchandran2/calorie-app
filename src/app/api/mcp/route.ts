import { asUser, currentGen, noStore, resourceMetadataUrl, unseal } from "@/lib/oauth";
import { TOOLS, callTool } from "@/lib/mcpTools";

// Remote MCP server for the Claude connector (Streamable HTTP, stateless,
// JSON responses). Tokens come from the OAuth flow in /api/oauth.
export const maxDuration = 60;

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const INSTRUCTIONS =
  "Snap & Track is the user's calorie and macro tracker. Use get_day for today's totals and what's left of the calorie goal, get_week for the last 7 days, get_range for any longer period, log_meal to record food they describe, and list_saved_meals / log_saved_meal for meals they have saved (like 'my usual breakfast'). Calories are kcal; times are in the user's time zone.";

type RpcRequest = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

export async function POST(req: Request) {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const access = await unseal(token, "at");
  if (!access || (await currentGen(access.sub)) !== access.gen) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Sign in to Snap & Track to continue." } },
      {
        status: 401,
        headers: {
          ...noStore,
          "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl(req)}"${token ? ', error="invalid_token"' : ""}`,
        },
      },
    );
  }

  let message: RpcRequest;
  try {
    message = await req.json();
  } catch {
    return rpcError(null, -32700, "Parse error", 400);
  }
  if (Array.isArray(message) || !message || message.jsonrpc !== "2.0" || typeof message.method !== "string")
    return rpcError(null, -32600, "Invalid request", 400);

  // Notifications and responses from the client need no reply.
  if (message.id === undefined || message.id === null) return new Response(null, { status: 202 });
  const id = message.id;

  switch (message.method) {
    case "initialize": {
      const asked = String(message.params?.protocolVersion ?? "");
      return result(id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "snap-and-track", title: "Snap & Track", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return result(id, {});
    case "tools/list":
      return result(id, { tools: TOOLS });
    case "tools/call": {
      const name = String(message.params?.name ?? "");
      const args = (message.params?.arguments ?? {}) as Record<string, unknown>;
      if (!TOOLS.some((t) => t.name === name)) return rpcError(id, -32602, `Unknown tool: ${name}`);
      return result(id, await callTool(asUser(access.sat), name, args));
    }
    default:
      return rpcError(id, -32601, `Method not found: ${message.method}`);
  }
}

// No server-to-client stream: this server only answers requests.
export function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
export function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}

const result = (id: string | number, value: unknown) =>
  Response.json({ jsonrpc: "2.0", id, result: value }, { headers: noStore });
const rpcError = (id: string | number | null, code: number, message: string, status = 200) =>
  Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { status, headers: noStore });
