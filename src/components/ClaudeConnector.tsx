"use client";

import { useState } from "react";
import { apiHeaders } from "@/lib/api";
import { feedback } from "@/lib/feedback";
import { snack, snackError } from "@/lib/snackbar";
import Icon from "@/components/ui/Icon";

// Me screen: add Snap & Track to Claude (and Claude Duet) as a connector.
export default function ClaudeConnector() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // Only shown after a tap, so this never runs during server rendering.
  const url = open ? `${window.location.origin}/api/mcp` : "";

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      feedback("tap", 8);
      snack(`${what} copied.`);
    } catch {
      snackError(`Couldn't copy. Select the ${what.toLowerCase()} and copy it by hand.`);
    }
  };

  async function post(path: string) {
    const res = await fetch(path, { method: "POST", headers: await apiHeaders(false) });
    const body = (await res.json()) as { code?: string; error?: string };
    if (!res.ok) throw new Error(body.error ?? "Something went wrong.");
    return body;
  }

  async function getCode() {
    setBusy(true);
    try {
      const { code } = await post("/api/oauth/approval");
      setCode(code ?? "");
      await copy(code ?? "", "Approval code");
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Couldn't make a code.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!confirm("Disconnect Claude? It loses access until you connect again.")) return;
    setBusy(true);
    try {
      await post("/api/oauth/disconnect");
      setCode("");
      snack("Claude disconnected.");
    } catch (e) {
      snackError(e instanceof Error ? e.message : "Couldn't disconnect.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-4" aria-label="Claude">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/15 text-brand">
          <Icon name="sparkle" size={22} filled />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Claude</h2>
          <p className="text-xs text-muted">
            Let Claude and Claude Duet see your meals and totals, and log meals you tell them about.
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="btn-primary min-h-11 px-4 text-sm"
        >
          {open ? "Hide steps" : "Connect"}
        </button>
        <button onClick={getCode} disabled={busy} className="btn-secondary min-h-11 px-4 text-sm">
          Get approval code
        </button>
        <button onClick={disconnect} disabled={busy} className="min-h-11 px-3 text-sm font-semibold text-muted">
          Disconnect
        </button>
      </div>

      {open && (
        <div className="mt-3 space-y-3">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            <li>In Claude, open Settings → Connectors → Add custom connector.</li>
            <li>Name it Snap &amp; Track and paste the URL below.</li>
            <li>
              Tap Connect. When Snap &amp; Track asks, tap <strong>Get approval code</strong> here, then paste it
              there and tap Allow.
            </li>
          </ol>
          <div className="flex items-center gap-2 rounded-2xl bg-surface-2 p-3">
            <code className="min-w-0 flex-1 break-all text-xs">{url}</code>
            <button
              onClick={() => copy(url, "Connector URL")}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background"
              aria-label="Copy connector URL"
            >
              <Icon name="copy" size={18} />
            </button>
          </div>
        </div>
      )}

      {code && (
        <div className="mt-3 rounded-2xl bg-surface-2 p-3">
          <p className="text-xs font-semibold text-muted">Approval code, copied. It works for 10 minutes.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="line-clamp-2 min-w-0 flex-1 break-all text-xs">{code}</code>
            <button
              onClick={() => copy(code, "Approval code")}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background"
              aria-label="Copy approval code"
            >
              <Icon name="copy" size={18} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
