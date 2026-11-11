"use client";
import { useEffect, useState } from "react";
import { DEFAULT_GOALS, getGoals, updateGoals, type Goals } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import Icon from "@/components/ui/Icon";
const FIELDS: { key: keyof Goals; label: string; min: number; max: number }[] = [
  { key: "goal_kcal", label: "Daily calories", min: 500, max: 10000 },
  { key: "goal_protein_g", label: "Protein (g)", min: 0, max: 1000 },
  { key: "goal_carbs_g", label: "Carbs (g)", min: 0, max: 1000 },
  { key: "goal_fat_g", label: "Fat (g)", min: 0, max: 1000 },
];
export default function Me() {
  const [email, setEmail] = useState(""),
    [goals, setGoals] = useState<Goals>(DEFAULT_GOALS),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([supabase.auth.getUser(), getGoals()])
      .then(([auth, g]) => {
        if (active) {
          setEmail(auth.data.user?.email ?? "");
          setGoals(g);
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Couldn't load your profile.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    for (const f of FIELDS) {
      const value = goals[f.key];
      if (!Number.isInteger(value) || value < f.min || value > f.max) {
        setError(`${f.label} must be a whole number from ${f.min} to ${f.max}.`);
        return;
      }
    }
    setSaving(true);
    try {
      await updateGoals(goals);
      setMessage("Goals saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save goals.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pb-32 pt-8">
      <div>
        <p className="text-sm text-muted">Your account</p>
        <h1 className="text-3xl font-black">Me</h1>
      </div>
      <section className="card divide-y divide-black/5 p-2 dark:divide-white/5">
        <div className="flex items-center gap-3 p-4">
          <span className="rounded-full bg-surface-2 p-3 text-brand">
            <Icon name="user" />
          </span>
          <div>
            <p className="font-bold">Profile</p>
            <p className="text-sm text-muted">{email || "Signed in"}</p>
          </div>
        </div>
        <div className="p-4 text-sm text-muted">Snap &amp; Track · Photo in, macros out.</div>
      </section>
      <form onSubmit={save} className="card space-y-4 p-5">
        <div>
          <h2 className="text-lg font-extrabold">Daily goals</h2>
          <p className="text-sm text-muted">Adjust your nutrition targets.</p>
        </div>
        {loading ? (
          <p className="text-sm text-muted">Loading goals…</p>
        ) : (
          FIELDS.map((f) => (
            <label key={f.key} className="block text-sm font-semibold">
              {f.label}
              <input
                className="input mt-1 w-full"
                type="number"
                min={f.min}
                max={f.max}
                step="1"
                required
                value={goals[f.key]}
                onChange={(e) => setGoals({ ...goals, [f.key]: Number(e.target.value) })}
              />
            </label>
          ))
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm text-[var(--protein)]">
            {message}
          </p>
        )}
        <button disabled={loading || saving} className="btn-primary w-full">
          {saving ? "Saving…" : "Save goals"}
        </button>
      </form>
      <section className="card p-5">
        <h2 className="font-extrabold">Privacy</h2>
        <p className="mt-1 text-sm text-muted">Photos are analyzed by Google Gemini on the free tier.</p>
      </section>
      <button
        onClick={() => void supabase.auth.signOut()}
        className="btn-secondary flex w-full items-center justify-center gap-2 text-danger"
      >
        Sign out
      </button>
    </main>
  );
}
