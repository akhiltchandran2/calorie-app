import { describeMeal, requireUser } from "@/lib/server";

const MAX_AUDIO_BYTES = 1.5 * 1024 * 1024;


export async function POST(req: Request) {
  const denied = await requireUser(req);
  if (denied) return denied;

  let body: { text?: unknown; audio?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text.slice(0, 500).trim() : "";
  let audio: { data: string; mimeType: string } | null = null;
  if (body.audio !== undefined) {
    if (!body.audio || typeof body.audio !== "object")
      return Response.json({ error: "Invalid audio" }, { status: 400 });
    const candidate = body.audio as { data?: unknown; mimeType?: unknown };
    if (
      typeof candidate.data !== "string" ||
      typeof candidate.mimeType !== "string" ||
      !candidate.mimeType.startsWith("audio/") ||
      candidate.data.length * 0.75 > MAX_AUDIO_BYTES
    )
      return Response.json({ error: "Audio missing, too large, or unsupported" }, { status: 400 });
    audio = { data: candidate.data, mimeType: candidate.mimeType };
  }
  if (!text && !audio) return Response.json({ error: "Describe what you ate" }, { status: 400 });

  const parts = audio
    ? [
        { inlineData: { mimeType: audio.mimeType, data: audio.data } },
        { text: text ? `Additional meal details: ${text}` : "Analyze the spoken meal description." },
      ]
    : [{ text: `Meal description: ${text}` }];
  const result = await describeMeal(parts, req);
  if ("response" in result) return result.response;
  return Response.json(result.data);
}
