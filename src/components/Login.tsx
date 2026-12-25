"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import Icon from "@/components/ui/Icon";
import { snackError, useSnackError } from "@/lib/snackbar";

export default function Login() {
  const [email, setEmail] = useState(""),
    [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle"),
    [error, setError] = useState("");
  useSnackError(error);
  const [google, setGoogle] = useState(false);
  // Show the Google button only once Google is turned on in Supabase.
  const [googleReady, setGoogleReady] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((settings: { external?: { google?: boolean } } | null) => {
        if (live) setGoogleReady(settings?.external?.google === true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  // A failed Google sign-in comes back as ?error_description=… on this page.
  useEffect(() => {
    const url = new URL(window.location.href);
    const params = new URLSearchParams(url.hash.slice(1));
    const message = url.searchParams.get("error_description") ?? params.get("error_description");
    if (!message) return;
    snackError(`Google sign-in failed: ${message}`);
    window.history.replaceState(null, "", url.pathname);
  }, []);
  async function signInWithGoogle() {
    setGoogle(true);
    setError("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin, queryParams: { prompt: "select_account" } },
    });
    // On success the page leaves for Google, so only failures land here.
    if (error) {
      setError(
        /not enabled|unsupported provider/i.test(error.message)
          ? "Google sign-in isn't set up yet. Use the email link for now."
          : error.message,
      );
      setGoogle(false);
    }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    setError("");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      setError(error.message);
      setState("error");
    } else setState("sent");
  }
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-6 px-6 pb-10 pt-6">
      <div className="relative flex h-64 w-full max-w-sm items-center justify-center overflow-hidden rounded-[2rem] bg-[radial-gradient(ellipse_at_center,var(--surface)_0%,var(--background)_70%)]">
        <svg
          viewBox="0 0 300 230"
          className="h-full w-full"
          role="img"
          aria-label="A plate framed by a camera viewfinder"
        >
          <path
            d="M59 58V36h34M241 58V36h-34M59 172v22h34M241 172v22h-34"
            fill="none"
            stroke="var(--brand)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle cx="150" cy="117" r="66" fill="var(--surface-2)" />
          <circle cx="150" cy="117" r="54" fill="var(--surface)" stroke="var(--brand)" strokeWidth="2" />
          <circle cx="150" cy="117" r="39" fill="#f5d8aa" />
          <path d="M120 112c10-18 24-15 29-3s16 13 25 2c8 13-3 30-20 30-22 0-38-10-34-29Z" fill="#6b9c43" />
          <circle cx="137" cy="111" r="7" fill="#e8590c" />
          <circle cx="165" cy="126" r="8" fill="#c92a2a" />
          <path
            d="M125 132c12 5 22 5 34-1"
            fill="none"
            stroke="#fff8f1"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="232" cy="70" r="5" fill="var(--brand)" />
        </svg>
      </div>
      <header className="text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand)] text-[var(--brand-ink)]">
          <Icon name="camera" size={25} />
        </div>
        <h1 className="text-3xl font-black tracking-tight">Snap &amp; Track</h1>
        <p className="mt-1 text-muted">Photo in, macros out.</p>
      </header>
      {state === "sent" ? (
        <section className="card w-full max-w-sm p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-brand">
            <Icon name="mail" size={24} />
          </div>
          <h2 className="text-lg font-extrabold">Check your email</h2>
          <p className="mt-2 text-sm text-muted">
            Check <strong className="text-foreground">{email}</strong> for a sign-in link. Open it on this
            device.
          </p>
          <button
            onClick={() => setState("idle")}
            className="mt-4 min-h-11 font-bold text-brand underline-offset-4 hover:underline"
          >
            Use a different email
          </button>
        </section>
      ) : (
        <form onSubmit={send} className="card flex w-full max-w-sm flex-col gap-3 p-5">
          {googleReady && (
            <>
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                disabled={google}
                className="btn-secondary flex min-h-12 items-center justify-center gap-3 font-semibold"
              >
                {/* Google's "G" mark, in its brand colours as Google's sign-in guidelines require. */}
                <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                {google ? "Opening Google…" : "Continue with Google"}
              </button>
              <div className="flex items-center gap-3 text-xs text-muted" aria-hidden="true">
                <span className="h-px flex-1 bg-current opacity-30" />
                or
                <span className="h-px flex-1 bg-current opacity-30" />
              </div>
            </>
          )}
          <label htmlFor="email" className="text-sm font-bold">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="field"
            placeholder="you@example.com"
          />
          <button
            className="btn-primary flex items-center justify-center gap-2"
            disabled={state === "sending"}
          >
            {state === "sending" && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                aria-hidden="true"
              />
            )}
            {state === "sending" ? "Sending…" : "Send magic link"}
          </button>
        </form>
      )}
    </main>
  );
}
