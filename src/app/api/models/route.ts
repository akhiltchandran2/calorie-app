import { AI_MODELS } from "@/lib/models";
import { availableModels, requireUser } from "@/lib/server";

// GET /api/models: the AI models from Settings that answer right now.
// Checking costs one tiny request per model, so a result is reused for 30
// minutes by this server instance and by the browser.
const TTL_MS = 30 * 60_000;
let cached: { at: number; available: string[] } | null = null;

export async function GET(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;
  if (!cached || Date.now() - cached.at > TTL_MS) {
    const ids = AI_MODELS.map((m) => m.id).filter((id) => id !== "auto");
    cached = { at: Date.now(), available: await availableModels(ids) };
  }
  return Response.json(
    { available: cached.available, checked_at: new Date(cached.at).toISOString() },
    { headers: { "cache-control": "private, max-age=1800" } },
  );
}
