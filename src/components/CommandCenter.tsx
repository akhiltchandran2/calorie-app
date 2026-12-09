"use client";

import { useState } from "react";
import { apiHeaders } from "@/lib/api";
import { feedback } from "@/lib/feedback";
import { snack, snackError } from "@/lib/snackbar";
import Icon from "@/components/ui/Icon";

// Me screen: a limited token for the Command Center app, which shows
// today's calories and protein from Snap & Track.
export default function CommandCenter() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      feedback("tap", 8);
      snack(`${what} copied.`);
    } catch {
      snackError(`Couldn't copy. Select the ${what.toLowerCase()} and copy it by hand.`);
    }
  };

  async function call(method: "POST" | "DELETE") {
    const res = await fetch("/api/app-token", { method, headers: await apiHeaders(false) });
    const body = (await res.json()) as { token?: string; error?: string };
    if (!res.ok) throw new Error(body.error ?? "Something went wrong.");
    return body;
  }

  async function create() {
    if (!confirm("Make a new Command Center token? Any token you made before stops working.")) return;
    setBusy(true);
    try {
      const { token } = await call("POST");
      setToken(token ?? "");
      await copy(token ?? "", "Token");
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Couldn't make a token.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!confirm("Turn off Command Center access? It stops showing your calories.")) return;
    setBusy(true);
    try {
      await call("DELETE");
      setToken("");
      snack("Command Center access turned off.");
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Couldn't turn off access.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-4" aria-label="Command Center">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/15 text-brand">
          <Icon name="bars" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Command Center</h2>
          <p className="text-xs text-muted">
            Show calories left and protein in your Command Center app, and log your saved meals in one tap. It
            can&apos;t log anything else, edit or delete.
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={create} disabled={busy} className="btn-primary min-h-11 px-4 text-sm">
          {busy ? "Working…" : "Make token"}
        </button>
        <button onClick={revoke} disabled={busy} className="min-h-11 px-3 text-sm font-semibold text-muted">
          Turn off
        </button>
      </div>

      {token && (
        <div className="mt-3 space-y-2 rounded-2xl bg-surface-2 p-3">
          <p className="text-xs font-semibold text-muted">
            Token copied. It&apos;s shown only once. In Vercel, set it as SNAPTRACK_TOKEN on the Command Center
            project, with SNAPTRACK_BASE_URL set to {typeof window === "undefined" ? "" : window.location.origin},
            then redeploy.
          </p>
          <div className="flex items-center gap-2">
            <code className="line-clamp-2 min-w-0 flex-1 break-all text-xs">{token}</code>
            <button
              onClick={() => copy(token, "Token")}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background"
              aria-label="Copy token"
            >
              <Icon name="copy" size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
