"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import Icon from "@/components/ui/Icon";

export default function Login() {
  const [email, setEmail] = useState(""),
    [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle"),
    [error, setError] = useState("");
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
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-white">
          <Icon name="camera" size={25} />
        </div>
        <h1 className="text-3xl font-black tracking-tight">Snap &amp; Track</h1>
        <p className="mt-1 text-muted">Photo in, macros out.</p>
      </header>
      {state === "sent" ? (
        <section className="card w-full max-w-sm p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-brand">
            <span className="text-2xl" aria-hidden>
              ✉
            </span>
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
          {state === "error" && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </form>
      )}
    </main>
  );
}
