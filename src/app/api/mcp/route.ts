import type { SupabaseClient } from "@supabase/supabase-js";
import {
  appTokenUser,
  asUser,
  currentGen,
  newSession,
  noStore,
  resourceMetadataUrl,
  unseal,
} from "@/lib/oauth";
import { TOOLS, callTool } from "@/lib/mcpTools";

// Remote MCP server for the Claude connector (Streamable HTTP, stateless,
// JSON responses). Tokens come from the OAuth flow in /api/oauth, or are
// read-only app tokens from Me → Command Center (see /api/app-token).
export const maxDuration = 60;

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const INSTRUCTIONS =
  "Snap & Track is the user's calorie and macro tracker. Use get_day for today's totals and what's left of the calorie goal, get_week for the last 7 days, get_range for any longer period, log_meal to record food they describe, and list_saved_meals / log_saved_meal for meals they have saved (like 'my usual breakfast'). Calories are kcal; times are in the user's time zone.";

type RpcRequest = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

type Caller = { db: SupabaseClient; app: boolean };

// App tokens (Command Center) get the read tools plus logging one of the
// user's own saved meals. No free-text logging, edits or deletes.
const APP_WRITE_TOOLS = new Set(["log_saved_meal"]);

// Sessions for app tokens, reused while this server instance stays warm so
// a Command Center refresh doesn't start a new sign-in each time.
const appSessions = new Map<string, { accessToken: string; expiresAt: number }>();

// Sign-ins in progress, so parallel calls share one. Each new magic link
// cancels the one before it, so parallel sign-ins fail all but the last.
const starting = new Map<string, Promise<string>>();

async function appSession(sub: string, email: string) {
  const cached = appSessions.get(sub);
  if (cached && cached.expiresAt - 120 > Date.now() / 1000) return cached.accessToken;
  let pending = starting.get(sub);
  if (!pending) {
    pending = startAppSession(sub, email).finally(() => starting.delete(sub));
    starting.set(sub, pending);
  }
  return pending;
}

// Other server instances can still cancel our link mid-sign-in, so try again
// after a short random wait.
async function startAppSession(sub: string, email: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const session = await newSession(email);
      appSessions.set(sub, { accessToken: session.access_token, expiresAt: session.expires_at ?? 0 });
      return session.access_token;
    } catch (err) {
      const expired = (err as { code?: string })?.code === "otp_expired";
      if (!expired || attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 150 + Math.random() * 450));
    }
  }
}

// Who is calling: a Claude OAuth access token, or a Command Center app token.
// App tokens are checked against their revocation counter on every call and
// get a limited tool list.
async function caller(token: string | undefined): Promise<Caller | null> {
  const access = await unseal(token, "at");
  if (access) return (await currentGen(access.sub)) === access.gen ? { db: asUser(access.sat), app: false } : null;
  const app = await unseal(token, "app");
  const email = app && (await appTokenUser(app));
  if (!app || !email) {
    if (app) {
      appSessions.delete(app.sub);
      console.warn("[mcp] Command Center token was replaced or turned off");
    }
    return null;
  }
  return { db: asUser(await appSession(app.sub, email)), app: true };
}

export async function POST(req: Request) {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const who = await caller(token);
  if (!who) {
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
  return handle(req, who);
}

async function handle(req: Request, who: Caller) {
  const tools = who.app ? TOOLS.filter((t) => t.annotations.readOnlyHint || APP_WRITE_TOOLS.has(t.name)) : TOOLS;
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
      return result(id, { tools });
    case "tools/call": {
      const name = String(message.params?.name ?? "");
      const args = (message.params?.arguments ?? {}) as Record<string, unknown>;
      if (!tools.some((t) => t.name === name)) return rpcError(id, -32602, `Unknown tool: ${name}`);
      return result(id, await callTool(who.db, name, args));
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
