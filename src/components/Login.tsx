"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // Signups are disabled in Supabase after the owner account exists.
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      setError(error.message);
      setState("error");
    } else setState("sent");
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6">
      <div className="text-center">
        <div className="text-6xl" aria-hidden>🍽️</div>
        <h1 className="mt-3 text-3xl font-black tracking-tight">Snap &amp; Track</h1>
        <p className="mt-1 text-muted">Photo in, macros out.</p>
      </div>
      {state === "sent" ? (
        <p className="card max-w-sm p-5 text-center">
          Check <b>{email}</b> for a sign-in link. Open it on this device.
        </p>
      ) : (
        <form onSubmit={send} className="card flex w-full max-w-sm flex-col gap-3 p-5">
          <label htmlFor="email" className="text-sm font-semibold">Email</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="field"
          />
          <button className="btn-primary" disabled={state === "sending"}>
            {state === "sending" ? "Sending…" : "Send magic link"}
          </button>
          {state === "error" && <p role="alert" className="text-sm text-danger">{error}</p>}
        </form>
      )}
    </main>
  );
}
