"use client";

import { useEffect, useState } from "react";
import { createShareLink, getShareLink, revokeShareLink, type ShareExpiry } from "@/lib/share";
import { feedback } from "@/lib/feedback";
import { snack, snackError } from "@/lib/snackbar";
import Icon from "@/components/ui/Icon";

export default function ShareLink() {
  const [loading, setLoading] = useState(true);
  const [exists, setExists] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [days, setDays] = useState<ShareExpiry>(7);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const link = await getShareLink();
    setExists(link.exists);
    setExpiresAt(link.expiresAt);
  };
  useEffect(() => {
    Promise.resolve()
      .then(refresh)
      .catch((error) => snackError(error instanceof Error ? error.message : "Couldn't load share link."))
      .finally(() => setLoading(false));
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      setUrl(await createShareLink(days));
      setExists(true);
      setExpiresAt(days === null ? null : new Date(Date.now() + days * 86400000).toISOString());
      feedback("success", [10, 40, 10]);
    } catch (error) {
      snackError(error instanceof Error ? error.message : "Couldn't create share link.");
    } finally {
      setBusy(false);
    }
  };
  const revoke = async () => {
    setBusy(true);
    try {
      await revokeShareLink();
      setExists(false);
      setUrl("");
      snack("Share link revoked.");
    } catch (error) {
      snackError(error instanceof Error ? error.message : "Couldn't revoke share link.");
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      feedback("tap", 8);
      snack("Share link copied.");
    } catch {
      snackError("Couldn't copy. Select the link and copy it by hand.");
    }
  };

  return (
    <section className="card p-4" aria-label="Share with someone">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--protein)]/15 text-[var(--protein)]">
          <Icon name="mail" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">Share with someone</h2>
          <p className="text-xs text-muted">
            Meal names and totals for 7 days, your goals, and weight trend. No photos or notes.
          </p>
        </div>
      </div>

      {loading ? (
        <p className="mt-3 text-sm text-muted">Loading share link…</p>
      ) : (
        <div className="mt-3 space-y-3">
          {!exists && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="share-expiry">
                Link expiry
              </label>
              {/* appearance-none: iOS draws its own short select and ignores the height. */}
              <span className="relative flex">
                <select
                  id="share-expiry"
                  className="h-12 appearance-none rounded-full bg-surface-2 pl-4 pr-10 text-sm"
                  value={days ?? "never"}
                  onChange={(event) =>
                    setDays(event.target.value === "never" ? null : (Number(event.target.value) as 7 | 30))
                  }
                >
                  <option value={7}>Expires in 7 days</option>
                  <option value={30}>Expires in 30 days</option>
                  <option value="never">No expiry</option>
                </select>
                <Icon
                  name="chevron-down"
                  size={16}
                  className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted"
                />
              </span>
              <button onClick={create} disabled={busy} className="btn-primary h-12 px-5 py-0 text-sm">
                Create link
              </button>
            </div>
          )}
          {exists && (
            <p className="text-xs text-muted">
              Active{expiresAt ? ` until ${new Date(expiresAt).toLocaleDateString()}` : " with no expiry"}.
            </p>
          )}
          {url && (
            <div className="rounded-2xl bg-surface-2 p-3">
              <p className="text-xs font-semibold text-muted">
                Copy or share this link now. It is shown only once.
              </p>
              <code className="mt-2 block break-all text-xs">{url}</code>
              <div className="mt-2 flex gap-2">
                <button onClick={copy} className="btn-secondary min-h-11 px-4 text-sm">
                  <Icon name="copy" size={18} /> Copy
                </button>
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <button
                    onClick={() => navigator.share({ url }).catch(() => {})}
                    className="btn-secondary min-h-11 px-4 text-sm"
                  >
                    <Icon name="mail" size={18} /> Share
                  </button>
                )}
              </div>
            </div>
          )}
          {exists && (
            <button
              onClick={revoke}
              disabled={busy}
              className="min-h-11 px-3 text-sm font-semibold text-muted"
            >
              Revoke link
            </button>
          )}
        </div>
      )}
    </section>
  );
}
