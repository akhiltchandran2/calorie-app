"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import Icon from "@/components/ui/Icon";

type Status =
  | { kind: "loading" }
  | { kind: "invalid"; message: string }
  | { kind: "ready"; client: string; email: string | null };

const PARAMS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state"];

function params() {
  const query = new URLSearchParams(window.location.search);
  return Object.fromEntries(PARAMS.flatMap((k) => (query.has(k) ? [[k, query.get(k)!]] : [])));
}

async function call(intent: string, extra: Record<string, unknown> = {}, token?: string) {
  const res = await fetch("/api/oauth/authorize", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ intent, params: params(), ...extra }),
  });
  return { ok: res.ok, body: (await res.json()) as { error?: string; redirect?: string; client_name?: string } };
}

// The consent screen Claude opens when you add Snap & Track as a connector.
// Signed in here: one tap to allow. Not signed in (Claude's sign-in sheet
// usually isn't): paste an approval code from Me → Claude in the app.
export default function ConnectClaude() {
  const [status, setStatus] = useState<Status>({ kind: "loading" });
  const [approval, setApproval] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    (async () => {
      const [{ ok, body }, { data }] = await Promise.all([call("check"), supabase.auth.getSession()]);
      if (!live) return;
      if (!ok) {
        // Problems Claude should hear about go straight back to it.
        if (body.redirect) window.location.replace(body.redirect);
        else setStatus({ kind: "invalid", message: body.error ?? "This link doesn't work." });
        return;
      }
      setStatus({ kind: "ready", client: body.client_name ?? "Claude", email: data.session?.user.email ?? null });
    })().catch(() => live && setStatus({ kind: "invalid", message: "Couldn't load. Check your connection." }));
    return () => {
      live = false;
    };
  }, []);

  async function allow(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const signedIn = status.kind === "ready" && status.email && !approval.trim();
      const token = signedIn ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
      const { ok, body } = await call("approve", signedIn ? {} : { approval: approval.trim() }, token);
      if (!ok || !body.redirect) throw new Error(body.error ?? "Couldn't connect.");
      window.location.replace(body.redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't connect.");
      setBusy(false);
    }
  }

  async function deny() {
    setBusy(true);
    const { body } = await call("deny");
    if (body.redirect) window.location.replace(body.redirect);
    else setBusy(false);
  }

  return (
    <main className="oauth-page mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-5 py-10">
      <header className="flex flex-col items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-[var(--brand)] text-[var(--brand-ink)]">
          <Icon name="sparkle" size={28} />
        </span>
        <h1 className="text-2xl font-black tracking-tight">Connect Claude to Snap &amp; Track</h1>
      </header>

      {status.kind === "loading" && <p className="text-center text-muted">Checking the request…</p>}

      {status.kind === "invalid" && (
        <section className="card p-5 text-center">
          <p className="font-semibold">{status.message}</p>
        </section>
      )}

      {status.kind === "ready" && (
        <form onSubmit={allow} className="card flex flex-col gap-4 p-5">
          <div>
            <p className="font-bold">{status.client} will be able to:</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              <li className="flex gap-2">
                <Icon name="check" size={18} className="shrink-0 text-brand" />
                See your meals, goals and daily totals
              </li>
              <li className="flex gap-2">
                <Icon name="check" size={18} className="shrink-0 text-brand" />
                Log meals you describe to it
              </li>
            </ul>
            <p className="mt-2 text-xs text-muted">
              It can&apos;t delete anything. Disconnect any time in the app under Me → Claude.
            </p>
          </div>

          {status.email ? (
            <p className="rounded-2xl bg-surface-2 p-3 text-sm">
              Signed in as <strong>{status.email}</strong>
            </p>
          ) : (
            <label className="flex flex-col gap-2">
              <span className="text-sm">
                Open Snap &amp; Track, go to <strong>Me → Connections → Claude</strong>, tap <strong>Get approval code</strong>,
                and paste it here.
              </span>
              <textarea
                value={approval}
                onChange={(e) => setApproval(e.target.value)}
                rows={3}
                required
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="Approval code"
                className="rounded-2xl bg-surface-2 p-3 font-mono text-xs outline-none"
              />
            </label>
          )}

          {error && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            <button type="button" onClick={deny} disabled={busy} className="btn-secondary min-h-12 flex-1">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="btn-primary min-h-12 flex-1">
              {busy ? "Connecting…" : "Allow"}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
