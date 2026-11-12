"use client";
import { useEffect, useState } from "react";
import { DEFAULT_GOALS, getGoals, updateGoals, type Goals } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { useStyle, useTheme, type StylePref, type ThemePref } from "@/lib/theme";
import Icon from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";
import Skeleton from "@/components/ui/Skeleton";
import Toast from "@/components/ui/Toast";

const FIELDS: { key: keyof Goals; label: string; min: number; max: number }[] = [
  { key: "goal_kcal", label: "Daily calories", min: 500, max: 10000 },
  { key: "goal_protein_g", label: "Protein (g)", min: 0, max: 1000 },
  { key: "goal_carbs_g", label: "Carbs (g)", min: 0, max: 1000 },
  { key: "goal_fat_g", label: "Fat (g)", min: 0, max: 1000 },
];
const MACROS = [
  { key: "goal_protein_g", label: "Protein", kcalPerGram: 4, color: "var(--protein)" },
  { key: "goal_carbs_g", label: "Carbs", kcalPerGram: 4, color: "var(--carbs)" },
  { key: "goal_fat_g", label: "Fat", kcalPerGram: 9, color: "var(--fat)" },
] as const;

const STYLE_OPTIONS: { value: StylePref; label: string }[] = [
  { value: "classic", label: "Classic" },
  { value: "minimal", label: "Minimal" },
];
const THEME_OPTIONS: { value: ThemePref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export default function Me() {
  const [theme, setTheme] = useTheme();
  const [style, setStyle] = useStyle();
  const [email, setEmail] = useState("");
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS);
  const [draft, setDraft] = useState<Goals>(DEFAULT_GOALS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([supabase.auth.getUser(), getGoals()])
      .then(([auth, g]) => {
        if (active) {
          setEmail(auth.data.user?.email ?? "");
          setGoals(g);
          setDraft(g);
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

  const macroCalories = goals.goal_protein_g * 4 + goals.goal_carbs_g * 4 + goals.goal_fat_g * 9;
  const draftMacroCalories = draft.goal_protein_g * 4 + draft.goal_carbs_g * 4 + draft.goal_fat_g * 9;
  const openEditor = () => {
    setDraft(goals);
    setError("");
    setEditorOpen(true);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    for (const f of FIELDS) {
      const value = draft[f.key];
      if (!Number.isInteger(value) || value < f.min || value > f.max) {
        setError(`${f.label} must be a whole number from ${f.min} to ${f.max}.`);
        return;
      }
    }
    setSaving(true);
    try {
      await updateGoals(draft);
      setGoals(draft);
      setEditorOpen(false);
      setToast("Goals saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save goals.");
    } finally {
      setSaving(false);
    }
  };
  const version = process.env.NEXT_PUBLIC_BUILD_ID?.slice(0, 7) || "dev";
  const avatar = email.trim().charAt(0).toUpperCase() || "U";

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pb-32 pt-8">
      <header className="flex items-center justify-between">
        <h1 className="text-[34px] font-black leading-tight tracking-tight">Me</h1>
        <button type="button" onClick={openEditor} aria-label="Edit goals" className="icon-btn">
          <Icon name="settings" size={21} />
        </button>
      </header>

      <section aria-label="Profile" className="card flex min-h-[92px] items-center gap-4 p-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand/15 text-xl font-black text-brand">
          {avatar}
        </span>
        <div className="min-w-0">
          <p className="truncate font-bold">{email || "Your account"}</p>
          <p className="mt-0.5 text-sm text-muted">Signed in</p>
        </div>
        <Icon name="chevron" size={20} className="ml-auto shrink-0 text-muted" />
      </section>

      <section aria-label="Daily goal summary" className="card space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-muted">Daily calorie goal</p>
            {loading ? (
              <Skeleton className="mt-2 h-10 w-36" />
            ) : (
              <p className="mt-1 text-4xl font-black tracking-tight tabular-nums">
                {goals.goal_kcal.toLocaleString()}{" "}
                <span className="text-base font-bold text-muted">kcal</span>
              </p>
            )}
          </div>
          {!loading && (
            <button onClick={openEditor} className="btn-outline min-h-11 shrink-0 gap-2 px-3 text-sm">
              <Icon name="pencil" size={18} /> Edit goals
            </button>
          )}
        </div>
        {!loading && (
          <div
            className="flex h-2.5 overflow-hidden rounded-full bg-surface-2"
            role="img"
            aria-label={`Macro calorie split: ${MACROS.map((macro) => {
              const grams = goals[macro.key];
              const percent = macroCalories
                ? Math.round((grams * macro.kcalPerGram * 100) / macroCalories)
                : 0;
              return `${macro.label} ${percent}%`;
            }).join(", ")}`}
          >
            {MACROS.map((macro) => {
              const grams = goals[macro.key];
              const percent = macroCalories ? (grams * macro.kcalPerGram * 100) / macroCalories : 0;
              return <span key={macro.key} style={{ width: `${percent}%`, backgroundColor: macro.color }} />;
            })}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {MACROS.map((macro) => {
            const grams = goals[macro.key];
            const percent = macroCalories ? Math.round((grams * macro.kcalPerGram * 100) / macroCalories) : 0;
            return (
              <div key={macro.key} className="min-w-0 rounded-2xl bg-surface-2 px-2 py-3">
                <p className="flex items-center justify-center gap-1.5 text-xs font-bold">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: macro.color }}
                  />
                  {macro.label}
                </p>
                {loading ? (
                  <Skeleton className="mx-auto mt-2 h-6 w-14" />
                ) : (
                  <>
                    <p className="mt-2 text-center text-xl font-extrabold tabular-nums">{grams} g</p>
                    <p className="text-center text-xs font-semibold text-muted tabular-nums">
                      {percent}% kcal
                    </p>
                  </>
                )}
              </div>
            );
          })}
        </div>
        {error && !editorOpen && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </section>

      <SettingsGroup title="Goals">
        <SettingsRow
          icon="target"
          title="Edit goals"
          detail="Daily calories and macros"
          onClick={openEditor}
        />
      </SettingsGroup>

      <SettingsGroup title="Appearance">
        <div className="space-y-4 px-4 py-4">
          <Segmented label="Style" value={style} options={STYLE_OPTIONS} onChange={setStyle} />
          <Segmented label="Mode" value={theme} options={THEME_OPTIONS} onChange={setTheme} />
          <p className="px-1 text-xs text-muted">System follows your phone&apos;s light or dark setting.</p>
        </div>
      </SettingsGroup>

      <SettingsGroup title="About">
        <div className="flex items-start gap-3 px-4 py-4">
          <span className="mt-0.5 text-muted">
            <Icon name="shield" size={20} />
          </span>
          <div>
            <p className="font-semibold">Privacy</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Photos are analyzed by Google Gemini on the free tier. Free-tier data may be used by Google to
              improve its products.
            </p>
          </div>
        </div>
        <div className="flex min-h-14 items-center justify-between px-4 py-3 text-sm">
          <span className="font-semibold">Version</span>
          <span className="text-muted">{version}</span>
        </div>
      </SettingsGroup>

      <SettingsGroup title="Account">
        {!confirmSignOut ? (
          <SettingsRow icon="refresh" title="Sign out" destructive onClick={() => setConfirmSignOut(true)} />
        ) : (
          <div className="space-y-3 p-4">
            <p className="font-semibold">Sign out of your account?</p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmSignOut(false)} className="btn-secondary min-h-11 flex-1">
                Cancel
              </button>
              <button
                onClick={() => void supabase.auth.signOut()}
                className="btn-primary min-h-11 flex-1 bg-danger"
              >
                Sign out
              </button>
            </div>
          </div>
        )}
      </SettingsGroup>

      <Sheet open={editorOpen} onClose={() => setEditorOpen(false)} title="Edit daily goals">
        <form onSubmit={save} className="space-y-4 pb-2">
          <p className="text-sm text-muted">Set targets that work for you.</p>
          {FIELDS.map((field) => (
            <label key={field.key} className="block text-sm font-semibold">
              {field.label}
              <input
                className="input mt-1 w-full"
                type="number"
                min={field.min}
                max={field.max}
                step="1"
                required
                value={draft[field.key]}
                onChange={(e) => setDraft({ ...draft, [field.key]: Number(e.target.value) })}
              />
            </label>
          ))}
          <p className="text-sm text-muted" aria-live="polite">
            Macros add up to {draftMacroCalories.toLocaleString()} kcal
            {draftMacroCalories === draft.goal_kcal
              ? " — right on target."
              : ` · ${Math.abs(draftMacroCalories - draft.goal_kcal).toLocaleString()} kcal ${draftMacroCalories > draft.goal_kcal ? "over" : "under"} your calorie goal.`}
          </p>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button disabled={saving} className="btn-primary min-h-12 w-full">
            {saving ? "Saving…" : "Save goals"}
          </button>
        </form>
      </Sheet>
      <Toast message={toast} onDismiss={() => setToast(null)} />
    </main>
  );
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="section-label mb-2 px-1">{title}</h2>
      <div className="card divide-y divide-black/5 overflow-hidden dark:divide-white/5">{children}</div>
    </section>
  );
}

function SettingsRow({
  icon,
  title,
  detail,
  destructive = false,
  onClick,
}: {
  icon: "pencil" | "refresh" | "target";
  title: string;
  detail?: string;
  destructive?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left ${destructive ? "text-danger" : ""}`}
    >
      <span className="text-muted">
        <Icon name={icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {detail && <span className="mt-0.5 block text-sm text-muted">{detail}</span>}
      </span>
      <Icon name="chevron" size={18} />
    </button>
  );
}

// Labelled segmented control (radio group) used for the appearance settings.
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 px-1 text-sm font-semibold">{label}</p>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid gap-1 rounded-2xl bg-surface-2 p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => (
          <button
            key={option.value}
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(option.value)}
            className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${
              value === option.value ? "bg-surface text-foreground shadow-sm" : "text-muted"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
