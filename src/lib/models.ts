// Gemini models the user can pick in Settings. Safe to import from client and
// server. "auto" uses the server's default order (fast free-tier models first).
export const AI_MODELS = [
  { id: "auto", label: "Auto", note: "Fastest available, falls back when busy" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", note: "Fast, light" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite", note: "Fast, older" },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash", note: "More accurate, slower" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", note: "Most capable, can be slow or busy" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", note: "Stable older model" },
] as const;
export type AiModelId = (typeof AI_MODELS)[number]["id"];
export const MODEL_HEADER = "x-ai-model";

export function isModelId(value: unknown): value is AiModelId {
  return AI_MODELS.some((m) => m.id === value);
}
