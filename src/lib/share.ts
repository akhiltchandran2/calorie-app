import { sha256Hex } from "@/lib/health";
import { supabase } from "@/lib/supabase";

export type ShareExpiry = 7 | 30 | null;

export async function createShareLink(days: ShareExpiry): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Sign in to create a share link.");

  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = `sh_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  const expiresAt = days === null ? null : new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const { error: saveError } = await supabase.from("share_links").upsert({
    user_id: data.user.id,
    token_hash: await sha256Hex(token),
    expires_at: expiresAt,
  });
  if (saveError) throw saveError;
  return `${window.location.origin}/share/${token}`;
}

export async function getShareLink(): Promise<{ exists: boolean; expiresAt: string | null }> {
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) throw new Error("Sign in to manage your share link.");
  const { data: link, error } = await supabase
    .from("share_links")
    .select("expires_at")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (error) throw error;
  return { exists: Boolean(link), expiresAt: link?.expires_at ?? null };
}

export async function revokeShareLink(): Promise<void> {
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) throw new Error("Sign in to manage your share link.");
  const { error } = await supabase.from("share_links").delete().eq("user_id", data.user.id);
  if (error) throw error;
}
