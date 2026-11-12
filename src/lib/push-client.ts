import { supabase } from "@/lib/supabase";

export type PushSupport = "ok" | "needs-install" | "unsupported" | "no-key";

function urlBase64ToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

let keyPromise: Promise<string | null> | null = null;
function publicKey() {
  keyPromise ??= fetch("/api/push/key", { cache: "no-store" })
    .then((r) => r.json())
    .then((j: { key: string | null }) => j.key)
    .catch(() => {
      keyPromise = null; // retry next time
      return null;
    });
  return keyPromise;
}

export async function pushSupport(): Promise<PushSupport> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return "unsupported";
  }
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (/iPad|iPhone|iPod/.test(navigator.userAgent) && !standalone) return "needs-install";
  return (await publicKey()) ? "ok" : "no-key";
}

export async function enablePush() {
  if ((await pushSupport()) !== "ok") throw new Error("Push notifications are unavailable in this browser.");
  const key = (await publicKey())!;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Allow notifications to enable meal reminders.");
  const registration = await navigator.serviceWorker.register("/sw.js");
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key),
  });
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth)
    throw new Error("Could not read the push subscription.");
  const { error } = await supabase
    .from("push_subscriptions")
    .upsert(
      { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth },
      { onConflict: "endpoint" },
    );
  if (error) {
    await subscription.unsubscribe();
    throw error;
  }
}

export async function disablePush() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
    if (error) throw error;
  }
}
