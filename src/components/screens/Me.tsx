"use client";
import { forgetRatingGoals, PLANS, PLAN_LABEL, type Plan } from "@/lib/rating";
import { savePlan, usePlan } from "@/lib/goalPlan";
import { CHANGELOG } from "@/lib/changelog";
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_GOALS,
  getGoals,
  getAvatarUrl,
  getReminderSettings,
  hasHealthKey,
  type ReminderSettings,
  removeAvatar,
  updateGoals,
  uploadAvatar,
  type Goals,
} from "@/lib/data";
import AvatarCropper from "@/components/AvatarCropper";
import { AI_MODELS } from "@/lib/models";
import { usePref, setPref, getPref } from "@/lib/prefs";
import { feedback, haptic, play } from "@/lib/feedback";
import { getFastingSettings, type FastingSettings as FastingSettingsData } from "@/lib/fasting";
import { getShareLink } from "@/lib/share";
import { supabase } from "@/lib/supabase";
import { ACCENTS, useAccent, useStyle, useTheme, type StylePref, type ThemePref } from "@/lib/theme";
import Icon, { type IconName } from "@/components/ui/Icon";
import Sheet from "@/components/ui/Sheet";
import Skeleton from "@/components/ui/Skeleton";
import WeightCard from "@/components/WeightCard";
import Reminders from "@/components/Reminders";
import AppleHealth from "@/components/AppleHealth";
import ClaudeConnector from "@/components/ClaudeConnector";
import CommandCenter from "@/components/CommandCenter";
import FastingSettings from "@/components/FastingSettings";
import ShareLink from "@/components/ShareLink";
import SmartTarget from "@/components/SmartTarget";
import { exportCsv } from "@/lib/export";
import { snack, useSnackError } from "@/lib/snackbar";
import { getAvailableModels } from "@/lib/api";
import Avatar from "@/components/ui/Avatar";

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

// One-tap macro splits: protein / carbs / fat as % of calories.
const PRESETS: { label: string; split: [number, number, number] }[] = [
  { label: "Balanced", split: [30, 40, 30] },
  { label: "High protein", split: [40, 30, 30] },
  { label: "Low carb", split: [35, 20, 45] },
];

// Grams for each macro from a calorie goal and a % split, rounded to 5 g.
function applyPreset(kcal: number, [p, c, f]: [number, number, number]): Goals {
  const grams = (pct: number, perGram: number) => Math.round((kcal * pct) / 100 / perGram / 5) * 5;
  return { goal_kcal: kcal, goal_protein_g: grams(p, 4), goal_carbs_g: grams(c, 4), goal_fat_g: grams(f, 9) };
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

const STYLE_OPTIONS: { value: StylePref; label: string }[] = [
  { value: "minimal", label: "Minimal" },
  { value: "raw", label: "Raw" },
  { value: "vivid", label: "Vivid" },
  { value: "classic", label: "Classic" },
];
// Swatch colors; keep in sync with the [data-accent] values in globals.css.
const ACCENT_SWATCH: Record<(typeof ACCENTS)[number], string> = {
  green: "#1f9d6b",
  blue: "#2f6fde",
  violet: "#7a5af5",
  orange: "#e8590c",
  rose: "#e0457b",
};
const THEME_OPTIONS: { value: ThemePref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export type MeSection = Section;
type Section = "plan" | "day" | "look" | "ai" | "connect";
type MeRow = {
  id: string;
  icon: IconName;
  title: string;
  detail: string;
  // Shown in amber: something here still needs setting up.
  attention?: boolean;
  section?: Section;
  anchor?: string;
  action?: () => void;
  busy?: boolean;
  keywords?: string;
};
type MeStatus = {
  health?: boolean;
  reminders?: ReminderSettings;
  fasting?: FastingSettingsData | null;
  shared?: boolean;
};

export default function Me({
  initialSection,
  demo,
}: {
  initialSection?: Section;
  // The preview page's made-up account, so long emails and photos can be checked.
  demo?: { email: string; avatarUrl: string | null };
} = {}) {
  const sounds = usePref("sounds");
  const soundInSilent = usePref("soundInSilent");
  const haptics = usePref("haptics");
  const motion = usePref("motion");
  const aiModel = usePref("aiModel");
  const [theme, setTheme] = useTheme();
  const [style, setStyle] = useStyle();
  const [accent, setAccent] = useAccent();
  const [email, setEmail] = useState(demo?.email ?? "");
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS);
  const [draft, setDraft] = useState<Goals>(DEFAULT_GOALS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [error, setError] = useState("");
  useSnackError(error);
  const [avatarUrl, setAvatarUrl] = useState<string | null | undefined>(demo ? demo.avatarUrl : undefined); // undefined: loading
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  useSnackError(avatarError);
  const [modelOpen, setModelOpen] = useState(false);
  // Models that answered the server's check; null while checking. If the
  // check fails, every model is offered (the server still falls back).
  const [workingModels, setWorkingModels] = useState<string[] | null>(null);
  useEffect(() => {
    let active = true;
    getAvailableModels()
      .catch(() => AI_MODELS.map((m) => m.id as string))
      .then((ids) => {
        if (!active) return;
        setWorkingModels(ids);
        const picked = getPref("aiModel");
        if (picked !== "auto" && !ids.includes(picked)) {
          setPref("aiModel", "auto");
          const label = AI_MODELS.find((m) => m.id === picked)?.label ?? "Your AI model";
          snack(`${label} isn't working right now, so the app switched to Auto.`, { kind: "info" });
        }
      });
    return () => {
      active = false;
    };
  }, []);
  const modelChoices = AI_MODELS.filter(
    (m) => m.id === "auto" || workingModels === null || workingModels.includes(m.id),
  );
  const hiddenModels = workingModels === null ? 0 : AI_MODELS.length - modelChoices.length;
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    void Promise.all([supabase.auth.getUser(), getGoals()])
      .then(([auth, g]) => {
        if (active) {
          if (!demo) setEmail(auth.data.user?.email ?? "");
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
  const isDemo = !!demo;
  useEffect(() => {
    if (isDemo) return;
    void getAvatarUrl()
      .then(setAvatarUrl)
      .catch(() => {
        setAvatarUrl(null);
        setAvatarError("Couldn't load your photo.");
      });
  }, [isDemo]);

  const macroCalories = goals.goal_protein_g * 4 + goals.goal_carbs_g * 4 + goals.goal_fat_g * 9;
  const draftMacroCalories = draft.goal_protein_g * 4 + draft.goal_carbs_g * 4 + draft.goal_fat_g * 9;
  // Cut, maintain or bulk: scores each meal and guides the coach and Claude.
  const { plan, chosen: planChosen } = usePlan();
  const [planDraft, setPlanDraft] = useState<Plan>(plan);
  const openEditor = () => {
    setDraft(goals);
    setPlanDraft(plan);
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
      forgetRatingGoals(draft);
      if (planDraft !== plan || !planChosen) await savePlan(planDraft);
      setGoals(draft);
      setEditorOpen(false);
      snack("Goals saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save goals.");
    } finally {
      setSaving(false);
    }
  };
  const version = process.env.NEXT_PUBLIC_BUILD_ID?.slice(0, 7) || "dev";
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const avatar = email.trim().charAt(0).toUpperCase() || "U";
  const exportData = async () => {
    setExporting(true);
    try {
      await exportCsv();
      snack("Your CSV export is ready.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't export your data.");
    } finally {
      setExporting(false);
    }
  };
  // Picking a photo opens the square cropper; saving it uploads the crop.
  const [cropFile, setCropFile] = useState<File | null>(null);
  const changeAvatar = (file?: File) => {
    if (file) setCropFile(file);
    if (fileInput.current) fileInput.current.value = "";
  };
  const saveAvatar = async (photo: Blob) => {
    setCropFile(null);
    setAvatarError("");
    setAvatarBusy(true);
    try {
      await uploadAvatar(photo);
      setAvatarUrl(await getAvatarUrl());
    } catch (e) {
      setAvatarError(e instanceof Error ? e.message : "Couldn't upload your photo.");
    } finally {
      setAvatarBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };
  const deleteAvatar = async () => {
    setAvatarError("");
    setAvatarBusy(true);
    try {
      await removeAvatar();
      setAvatarUrl(await getAvatarUrl());
    } catch (e) {
      setAvatarError(e instanceof Error ? e.message : "Couldn't remove your photo.");
    } finally {
      setAvatarBusy(false);
    }
  };
  const togglePref = (key: "sounds" | "soundInSilent" | "haptics" | "motion", value: boolean) => {
    setPref(key, value);
    if ((key === "sounds" || key === "soundInSilent") && value) play("toggle");
    if (key === "haptics" && value) haptic(15);
  };

  const [page, setPage] = useState<{ id: Section; anchor: string | null } | null>(
    initialSection ? { id: initialSection, anchor: null } : null,
  );
  const section = page?.id ?? null;
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<MeStatus>({});
  const openSection = (id: Section, anchor?: string) => {
    setQuery("");
    setPage({ id, anchor: anchor ?? null });
  };
  // Opening a page brings the tapped setting into view (keeping the back button when it
  // already fits); going back starts at the top.
  useEffect(() => {
    const id = page?.anchor;
    const frame = requestAnimationFrame(() => {
      const el = id ? document.getElementById(id) : null;
      if (el) el.scrollIntoView({ block: "nearest" });
      else window.scrollTo({ top: 0 });
    });
    return () => cancelAnimationFrame(frame);
  }, [page]);
  // Live details for the hub's rows, read again each time you come back to it.
  useEffect(() => {
    if (section) return;
    let live = true;
    void Promise.allSettled([
      hasHealthKey(),
      getReminderSettings(),
      getFastingSettings(),
      getShareLink(),
    ]).then(([health, reminders, fasting, share]) => {
      if (!live) return;
      setStatus({
        health: health.status === "fulfilled" ? health.value : undefined,
        reminders: reminders.status === "fulfilled" ? reminders.value : undefined,
        fasting: fasting.status === "fulfilled" ? fasting.value : undefined,
        shared: share.status === "fulfilled" ? share.value.exists : undefined,
      });
    });
    return () => {
      live = false;
    };
  }, [section]);
  // Me is a hub of categories, after Command Center's Settings. Each row shows a live
  // detail and opens its category's page at that setting.
  const sectionTitle: Record<Section, string> = {
    plan: "Your plan",
    day: "Your day",
    look: "Look and feel",
    ai: "AI",
    connect: "Connections",
  };
  const clockLabel = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  };
  const reminderDetail = !status.reminders
    ? "Reminders and evening recap"
    : status.reminders.reminders_enabled
      ? status.reminders.reminder_times.slice(0, 3).filter((t) => /^\d{2}:\d{2}$/.test(t)).length
        ? status.reminders.reminder_times
            .slice(0, 3)
            .filter((t) => /^\d{2}:\d{2}$/.test(t))
            .map(clockLabel)
            .join(", ")
        : "On"
      : "Off";
  const fastingDetail =
    status.fasting === undefined
      ? "Your eating window"
      : status.fasting?.fasting_enabled
        ? `Eat ${clockLabel(status.fasting.eating_start)} to ${clockLabel(status.fasting.eating_end)}`
        : "Off";
  const feelOn = [sounds && "Sounds", haptics && "Haptics", motion && "Animations"].filter(
    Boolean,
  ) as string[];
  const feelDetail =
    feelOn.length === 3 ? "All on" : feelOn.length === 0 ? "All off" : `${feelOn.join(" and ")} on`;
  const groups: { title: string; rows: MeRow[] }[] = [
    {
      title: "Your plan",
      rows: [
        {
          id: "goals",
          icon: "target",
          title: "Goals and plan",
          detail: loading
            ? "Daily calories and macros"
            : planChosen
              ? `${goals.goal_kcal.toLocaleString()} kcal · ${PLAN_LABEL[plan]}`
              : "Pick your plan",
          attention: !loading && !planChosen,
          section: "plan",
          anchor: "me-goals",
          keywords: "calories macros protein carbs fat cut bulk maintain edit daily",
        },
        {
          id: "smart",
          icon: "sparkle",
          title: "Smart target",
          detail: "A goal from your weight trend",
          section: "plan",
          anchor: "me-smart",
          keywords: "tdee adjust maintenance",
        },
        {
          id: "weight",
          icon: "scales",
          title: "Weight",
          detail: "Log it and see your trend",
          section: "plan",
          anchor: "me-weight",
          keywords: "kg body scale",
        },
      ],
    },
    {
      title: "Your day",
      rows: [
        {
          id: "reminders",
          icon: "bell",
          title: "Meal reminders",
          detail: reminderDetail,
          section: "day",
          anchor: "me-reminders",
          keywords: "notifications push recap evening",
        },
        {
          id: "fasting",
          icon: "timer",
          title: "Fasting window",
          detail: fastingDetail,
          section: "day",
          anchor: "me-fasting",
          keywords: "intermittent 16:8 eating window",
        },
      ],
    },
    {
      title: "Look and feel",
      rows: [
        {
          id: "appearance",
          icon: "palette",
          title: "Appearance",
          detail: `${STYLE_OPTIONS.find((o) => o.value === style)?.label ?? "Style"} · ${
            THEME_OPTIONS.find((o) => o.value === theme)?.label ?? "Mode"
          }`,
          section: "look",
          anchor: "me-appearance",
          keywords: "style theme dark light mode accent colour color minimal raw vivid classic",
        },
        {
          id: "feel",
          icon: "speaker",
          title: "Sounds, haptics and motion",
          detail: feelDetail,
          section: "look",
          anchor: "me-feel",
          keywords: "vibration silent animation reduce motion sound",
        },
      ],
    },
    {
      title: "AI",
      rows: [
        {
          id: "model",
          icon: "brain",
          title: "AI model",
          detail: AI_MODELS.find((m) => m.id === aiModel)?.label ?? "Auto",
          section: "ai",
          anchor: "me-model",
          keywords: "gemini photo analysis estimates",
        },
        {
          id: "privacy",
          icon: "shield",
          title: "Privacy",
          detail: "How your photos are analysed",
          section: "ai",
          anchor: "me-privacy",
          keywords: "google data free tier",
        },
      ],
    },
    {
      title: "Connections",
      rows: [
        {
          id: "health",
          icon: "heartbeat",
          title: "Apple Health",
          detail:
            status.health === undefined
              ? "Active calories, steps and exercise"
              : status.health
                ? "Linked"
                : "Not linked yet",
          section: "connect",
          anchor: "me-health",
          keywords: "sync shortcut key steps active energy workouts",
        },
        {
          id: "claude",
          icon: "plugs",
          title: "Claude",
          detail: "Let Claude see and log your meals",
          section: "connect",
          anchor: "me-claude",
          keywords: "mcp connector duet approval code",
        },
        {
          id: "cc",
          icon: "link",
          title: "Command Center",
          detail: "Calories left and protein in your day",
          section: "connect",
          anchor: "me-cc",
          keywords: "token",
        },
        {
          id: "share",
          icon: "share",
          title: "Share with someone",
          detail:
            status.shared === undefined
              ? "A read-only link to your day"
              : status.shared
                ? "Link is on"
                : "Off",
          section: "connect",
          anchor: "me-share",
          keywords: "link coach trainer friend",
        },
        {
          id: "shortcuts",
          icon: "camera",
          title: "Shortcuts",
          detail: "Snap a meal, or log one with Siri",
          section: "connect",
          anchor: "me-shortcuts",
          keywords: "siri home screen lock screen",
        },
      ],
    },
    {
      title: "Your data",
      rows: [
        {
          id: "export",
          icon: "download",
          title: "Export my data (CSV)",
          detail: exporting ? "Preparing your export…" : "Download all logged food items",
          action: () => void exportData(),
          busy: exporting,
          keywords: "csv download backup",
        },
        {
          id: "whatsnew",
          icon: "recent",
          title: "What's new",
          detail: CHANGELOG[0].title,
          action: () => setWhatsNewOpen(true),
          keywords: "changelog updates release notes",
        },
      ],
    },
  ];
  const q = query.trim().toLowerCase();
  const matches = q
    ? groups
        .flatMap((g) => g.rows)
        .filter((r) => `${r.title} ${r.detail} ${r.keywords ?? ""}`.toLowerCase().includes(q))
    : [];
  const pick = (row: MeRow) => {
    feedback("tap");
    if (row.action) row.action();
    else if (row.section) openSection(row.section, row.anchor);
  };

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] pt-8 md:max-w-2xl md:px-8">
      {section ? (
        <div key={section} className="appear flex min-w-0 flex-col gap-5">
          <header className="flex flex-col items-start gap-1">
            <button
              type="button"
              onClick={() => {
                feedback("tap");
                setPage(null);
              }}
              className="-ml-2 inline-flex min-h-11 items-center gap-1 px-2 text-sm font-semibold text-muted"
            >
              <Icon name="chevron-left" size={18} />
              Me
            </button>
            <h1 className="text-[34px] font-black leading-tight tracking-tight">{sectionTitle[section]}</h1>
          </header>

          {section === "plan" && (
            <>
              <div id="me-goals" className="scroll-mt-4">
                <section aria-label="Daily goal summary" className="card space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-muted">Daily calorie goal</p>
                      {loading ? (
                        <Skeleton className="mt-2 h-10 w-36" />
                      ) : (
                        <>
                          <p className="mt-1 text-4xl font-black tracking-tight tabular-nums">
                            {goals.goal_kcal.toLocaleString()}{" "}
                            <span className="text-base font-bold text-muted">kcal</span>
                          </p>
                          <p className="mt-1 text-sm text-muted">
                            {planChosen ? `Plan: ${PLAN_LABEL[plan]}` : "Pick your plan in Edit goals"}
                          </p>
                        </>
                      )}
                    </div>
                    {!loading && (
                      <button
                        onClick={openEditor}
                        className="btn-outline min-h-11 shrink-0 gap-2 px-3 text-sm"
                      >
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
                        return (
                          <span
                            key={macro.key}
                            style={{ width: `${percent}%`, backgroundColor: macro.color }}
                          />
                        );
                      })}
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2">
                    {MACROS.map((macro) => {
                      const grams = goals[macro.key];
                      const percent = macroCalories
                        ? Math.round((grams * macro.kcalPerGram * 100) / macroCalories)
                        : 0;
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
                              <p className="mt-2 text-center text-xl font-extrabold tabular-nums">
                                {grams} g
                              </p>
                              <p className="text-center text-xs font-semibold text-muted tabular-nums">
                                {percent}% kcal
                              </p>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
              <div id="me-smart" className="scroll-mt-4">
                <SmartTarget goals={goals} onGoals={setGoals} />
              </div>
              <div id="me-weight" className="scroll-mt-4">
                <WeightCard />
              </div>
            </>
          )}

          {section === "day" && (
            <>
              <div id="me-reminders" className="scroll-mt-4">
                <Reminders />
              </div>
              <div id="me-fasting" className="scroll-mt-4">
                <FastingSettings />
              </div>
            </>
          )}

          {section === "look" && (
            <>
              <div id="me-appearance" className="scroll-mt-4">
                <SettingsGroup title="Appearance">
                  <div className="space-y-4 px-4 py-4">
                    <Segmented label="Style" value={style} options={STYLE_OPTIONS} onChange={setStyle} />
                    {style !== "classic" && style !== "raw" && style !== "vivid" && (
                      <div>
                        <p className="mb-1.5 px-1 text-sm font-semibold">Accent</p>
                        <div role="radiogroup" aria-label="Accent color" className="flex gap-3 px-1">
                          {ACCENTS.map((name) => (
                            <button
                              key={name}
                              type="button"
                              role="radio"
                              aria-checked={accent === name}
                              aria-label={name.charAt(0).toUpperCase() + name.slice(1)}
                              onClick={() => setAccent(name)}
                              className={`flex h-11 w-11 items-center justify-center rounded-full ring-offset-2 ring-offset-surface transition ${
                                accent === name ? "ring-2 ring-foreground" : ""
                              }`}
                              style={{ background: ACCENT_SWATCH[name] }}
                            >
                              {accent === name && <Icon name="check" size={18} className="text-white" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <Segmented label="Mode" value={theme} options={THEME_OPTIONS} onChange={setTheme} />
                    <p className="px-1 text-xs text-muted">
                      System follows your phone&apos;s light or dark setting.
                    </p>
                  </div>
                </SettingsGroup>
              </div>
              <div id="me-feel" className="scroll-mt-4">
                <SettingsGroup title="Sounds, haptics and motion">
                  <SettingSwitch
                    title="Sounds"
                    value={sounds}
                    onChange={(value) => togglePref("sounds", value)}
                  />
                  {sounds && (
                    <SettingSwitch
                      title="Play in silent mode"
                      value={soundInSilent}
                      detail="iPhone: plays even with the silent switch on, briefly lowering music"
                      onChange={(value) => togglePref("soundInSilent", value)}
                    />
                  )}
                  <SettingSwitch
                    title="Haptics"
                    value={haptics}
                    detail="iPhone: needs iOS 18 or later"
                    onChange={(value) => togglePref("haptics", value)}
                  />
                  <SettingSwitch
                    title="Animations"
                    value={motion}
                    detail="Counts and appear effects"
                    onChange={(value) => togglePref("motion", value)}
                  />
                </SettingsGroup>
              </div>
            </>
          )}

          {section === "ai" && (
            <>
              <div id="me-model" className="scroll-mt-4">
                <SettingsGroup title="AI model">
                  <button
                    type="button"
                    onClick={() => setModelOpen(true)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">AI model</span>
                      <span className="mt-0.5 block text-sm text-muted">
                        {AI_MODELS.find((m) => m.id === aiModel)?.label}
                      </span>
                    </span>
                    <Icon name="chevron" size={18} />
                  </button>
                  <p className="px-4 pb-4 text-sm text-muted">
                    Used for photo analysis, describing meals, estimates and tips. Falls back to Auto if the
                    chosen model is busy.
                  </p>
                </SettingsGroup>
              </div>
              <div id="me-privacy" className="scroll-mt-4">
                <SettingsGroup title="Privacy">
                  <div className="flex items-start gap-3 px-4 py-4">
                    <span className="mt-0.5 text-muted">
                      <Icon name="shield" size={20} />
                    </span>
                    <div>
                      <p className="font-semibold">Privacy</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted">
                        Photos are analyzed by Google Gemini on the free tier. Free-tier data may be used by
                        Google to improve its products.
                      </p>
                    </div>
                  </div>
                </SettingsGroup>
              </div>
            </>
          )}

          {section === "connect" && (
            <>
              <div id="me-health" className="scroll-mt-4">
                <AppleHealth />
              </div>
              <div id="me-claude" className="scroll-mt-4">
                <ClaudeConnector />
              </div>
              <div id="me-cc" className="scroll-mt-4">
                <CommandCenter />
              </div>
              <div id="me-share" className="scroll-mt-4">
                <ShareLink />
              </div>
              <div id="me-shortcuts" className="scroll-mt-4">
                <SettingsGroup title="Shortcuts">
                  <SettingsRow
                    icon="camera"
                    title="Snap a Meal Shortcut"
                    detail="Opens the camera from your Home Screen or Lock Screen. Opens in Safari, so sign in there once."
                    onClick={() => window.location.assign("/snap-a-meal.shortcut")}
                  />
                  <SettingsRow
                    icon="mic"
                    title="Log a Meal with Siri"
                    detail="Say “Hey Siri, Log a Meal” and tell it what you ate. Paste your Apple Health sync key when Shortcuts asks."
                    onClick={() => window.location.assign("/log-a-meal.shortcut")}
                  />
                </SettingsGroup>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="appear flex min-w-0 flex-col gap-5">
          <header className="flex items-center justify-between">
            <h1 className="text-[34px] font-black leading-tight tracking-tight">Me</h1>
          </header>

          {/* One slim row. The photo's actions live in a small sheet so long emails don't wrap the card. */}
          <section aria-label="Profile" className="card overflow-hidden">
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => changeAvatar(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => {
                feedback("tap");
                setPhotoMenu(true);
              }}
              disabled={avatarBusy}
              aria-label={`${email || "Your account"}. ${avatarUrl ? "Change or remove photo" : "Add a photo"}`}
              className="flex min-h-[72px] w-full items-center gap-3 px-4 py-3 text-left"
            >
              <span className="relative size-12 shrink-0">
                <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-brand/15 text-lg font-black text-brand">
                  <Avatar url={avatarUrl} initial={avatar} />
                </span>
                {avatarBusy ? (
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 text-white">
                    <span className="size-5 animate-spin rounded-full border-2 border-current border-r-transparent" />
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-[var(--foreground)] text-[var(--background)] ring-2 ring-[var(--surface)]"
                  >
                    <Icon name={avatarUrl ? "pencil" : "camera"} size={11} />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{email || "Your account"}</span>
                <span className="mt-0.5 block truncate text-sm text-muted">
                  {avatarUrl ? "Change or remove photo" : "Add a photo"}
                </span>
              </span>
              <Icon name="chevron" size={18} className="shrink-0 text-muted" />
            </button>
          </section>

          <label className="relative block">
            <span className="sr-only">Search settings</span>
            <Icon
              name="search"
              size={18}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings"
              autoComplete="off"
              enterKeyHint="search"
              className="card min-h-12 w-full rounded-2xl pl-11 pr-4 text-base outline-none focus:ring-2 focus:ring-brand"
            />
          </label>

          {q ? (
            matches.length ? (
              <SettingsGroup title="Results">
                {matches.map((row) => (
                  <MeRowButton key={row.id} row={row} onPick={() => pick(row)} />
                ))}
              </SettingsGroup>
            ) : (
              <p className="card px-4 py-6 text-center text-sm text-muted">
                Nothing matches &ldquo;{query.trim()}&rdquo;.
              </p>
            )
          ) : (
            groups.map((group) => (
              <SettingsGroup key={group.title} title={group.title}>
                {group.rows.map((row) => (
                  <MeRowButton key={row.id} row={row} onPick={() => pick(row)} />
                ))}
              </SettingsGroup>
            ))
          )}

          <SettingsGroup title="Account">
            {!confirmSignOut ? (
              <SettingsRow
                icon="sign-out"
                title="Sign out"
                destructive
                onClick={() => setConfirmSignOut(true)}
              />
            ) : (
              <div className="space-y-3 p-4">
                <p className="font-semibold">Sign out of your account?</p>
                <div className="flex gap-2">
                  <button onClick={() => setConfirmSignOut(false)} className="btn-secondary min-h-11 flex-1">
                    Cancel
                  </button>
                  <button
                    onClick={() => void supabase.auth.signOut({ scope: "local" })}
                    className="btn-primary min-h-11 flex-1 bg-danger"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </SettingsGroup>
          <p className="text-center text-xs text-muted">Snap &amp; Track · Version {version}</p>
        </div>
      )}
      <Sheet open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} title="What's new">
        <div className="max-h-[70vh] space-y-5 overflow-y-auto pb-2">
          {CHANGELOG.map((entry, index) => (
            <section key={`${entry.date}-${index}`} aria-label={entry.title}>
              <p className="text-xs font-semibold text-muted">
                {new Date(`${entry.date}T12:00`).toLocaleDateString(undefined, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </p>
              <h3 className="mt-0.5 font-bold">{entry.title}</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted">
                {entry.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Sheet>
      <Sheet open={photoMenu} onClose={() => setPhotoMenu(false)} title="Profile photo">
        <div className="flex flex-col gap-2 pb-2">
          <button
            type="button"
            onClick={() => {
              setPhotoMenu(false);
              fileInput.current?.click();
            }}
            className="btn-secondary flex min-h-12 w-full items-center justify-center gap-2"
          >
            <Icon name="camera" size={18} />
            {avatarUrl ? "Change photo" : "Add a photo"}
          </button>
          {avatarUrl && (
            <button
              type="button"
              onClick={() => {
                setPhotoMenu(false);
                void deleteAvatar();
              }}
              className="btn-secondary flex min-h-12 w-full items-center justify-center gap-2 text-danger"
            >
              <Icon name="trash" size={18} />
              Remove photo
            </button>
          )}
        </div>
      </Sheet>
      <Sheet open={editorOpen} onClose={() => setEditorOpen(false)} title="Edit daily goals">
        <form onSubmit={save} className="space-y-5 pb-2">
          <div>
            <p className="mb-2 text-sm font-semibold">Your plan</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Your plan">
              {PLANS.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={planDraft === option}
                  onClick={() => setPlanDraft(option)}
                  className={`chip justify-center text-sm ${planDraft === option ? "chip-on" : ""}`}
                >
                  {PLAN_LABEL[option]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">
              Each meal is scored for this plan and what&apos;s left of today.
            </p>
          </div>

          <div className="rounded-2xl bg-surface-2 p-4">
            <p className="text-center text-sm font-semibold text-muted">Daily calories</p>
            <Stepper
              label="Daily calories"
              unit="kcal"
              value={draft.goal_kcal}
              step={50}
              min={500}
              max={10000}
              large
              onChange={(goal_kcal) => setDraft({ ...draft, goal_kcal })}
            />
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">Quick split</p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setDraft(applyPreset(draft.goal_kcal, preset.split))}
                  className="chip text-sm"
                >
                  {preset.label}
                  <span className="ml-1.5 font-normal text-muted">{preset.split.join("/")}</span>
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">Protein / carbs / fat as % of calories.</p>
          </div>

          <div className="space-y-2">
            {MACROS.map((macro) => (
              <div key={macro.key} className="flex items-center gap-3 rounded-2xl bg-surface-2 px-3 py-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: macro.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{macro.label}</span>
                  <span className="block text-xs text-muted tabular-nums">
                    {percent(draft[macro.key] * macro.kcalPerGram, draftMacroCalories)}% of calories
                  </span>
                </span>
                <Stepper
                  label={macro.label}
                  unit="g"
                  value={draft[macro.key]}
                  step={5}
                  min={0}
                  max={1000}
                  onChange={(grams) => setDraft({ ...draft, [macro.key]: grams })}
                />
              </div>
            ))}
          </div>

          <div aria-live="polite" className="space-y-2">
            <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
              {MACROS.map((macro) => (
                <span
                  key={macro.key}
                  style={{
                    width: `${percent(draft[macro.key] * macro.kcalPerGram, draftMacroCalories)}%`,
                    background: macro.color,
                  }}
                />
              ))}
            </div>
            {draftMacroCalories === draft.goal_kcal ? (
              <p className="text-sm text-muted">
                Macros add up to {draftMacroCalories.toLocaleString()} kcal, right on target.
              </p>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-muted">
                  Macros add up to{" "}
                  <b className="text-foreground">{draftMacroCalories.toLocaleString()} kcal</b>,{" "}
                  {Math.abs(draftMacroCalories - draft.goal_kcal).toLocaleString()}{" "}
                  {draftMacroCalories > draft.goal_kcal ? "over" : "under"} your goal.
                </p>
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, goal_kcal: draftMacroCalories })}
                  className="btn-outline min-h-10 shrink-0 px-3 text-sm"
                >
                  Use {draftMacroCalories.toLocaleString()}
                </button>
              </div>
            )}
          </div>

          <button disabled={saving} className="btn-primary min-h-12 w-full">
            {saving ? "Saving…" : "Save goals"}
          </button>
        </form>
      </Sheet>
      <Sheet open={modelOpen} onClose={() => setModelOpen(false)} title="AI model">
        <div role="radiogroup" aria-label="AI model" className="divide-y divide-black/5 dark:divide-white/5">
          {workingModels === null && (
            <p className="pb-3 text-sm text-muted">Checking which models are working…</p>
          )}
          {modelChoices.map((model) => (
            <button
              key={model.id}
              type="button"
              role="radio"
              aria-checked={aiModel === model.id}
              onClick={() => {
                setPref("aiModel", model.id);
                setModelOpen(false);
              }}
              className="flex min-h-14 w-full items-center gap-3 py-3 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{model.label}</span>
                <span className="mt-0.5 block text-sm text-muted">{model.note}</span>
              </span>
              {aiModel === model.id && <Icon name="check" size={20} className="text-brand" />}
            </button>
          ))}
          {hiddenModels > 0 && (
            <p className="pt-3 text-sm text-muted">
              {hiddenModels === 1 ? "1 model is" : `${hiddenModels} models are`} hidden because{" "}
              {hiddenModels === 1 ? "it isn't" : "they aren't"} responding right now.
            </p>
          )}
        </div>
      </Sheet>
      {cropFile && (
        <AvatarCropper
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onSave={(p) => void saveAvatar(p)}
        />
      )}
    </main>
  );
}

// A Me hub row: icon chip, title, a live detail and a chevron, as in Command Center's Settings.
function MeRowButton({ row, onPick }: { row: MeRow; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={row.busy}
      className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-60"
    >
      <span className="me-chip grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2">
        <Icon name={row.icon} size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{row.title}</span>
        <span
          className={`mt-0.5 block truncate text-sm ${row.attention ? "text-amber-700 dark:text-amber-400" : "text-muted"}`}
        >
          {row.detail}
        </span>
      </span>
      {row.busy ? (
        <span className="text-sm text-muted">Working…</span>
      ) : (
        <Icon name="chevron" size={18} className="shrink-0 text-muted" />
      )}
    </button>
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

function SettingSwitch({
  title,
  detail,
  value,
  onChange,
}: {
  title: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {detail && <span className="mt-0.5 block text-sm text-muted">{detail}</span>}
      </span>
      <span
        className={`min-w-12 rounded-full px-2 py-1 text-center text-xs font-bold ${value ? "bg-brand/15 text-brand" : "bg-surface-2 text-muted"}`}
      >
        {value ? "On" : "Off"}
      </span>
    </button>
  );
}

function SettingsRow({
  icon,
  title,
  detail,
  destructive = false,
  onClick,
}: {
  icon: "pencil" | "refresh" | "target" | "camera" | "mic" | "sign-out";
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

// Number field with − / + buttons and a unit, so it is obvious it can be
// changed. Typing still works; the buttons step by `step` within min..max.
function Stepper({
  label,
  unit,
  value,
  step,
  min,
  max,
  large = false,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  step: number;
  min: number;
  max: number;
  large?: boolean;
  onChange: (value: number) => void;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const button =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-foreground shadow-sm disabled:opacity-40";
  return (
    <div className={`flex items-center gap-2 ${large ? "mt-2 justify-center" : ""}`}>
      <button
        type="button"
        aria-label={`Decrease ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - step))}
        className={button}
      >
        <Icon name="minus" size={18} />
      </button>
      <label className="flex items-baseline justify-center gap-1">
        <input
          type="number"
          inputMode="numeric"
          aria-label={`${label} in ${unit}`}
          min={min}
          max={max}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
          onBlur={() => onChange(Number.isFinite(value) ? clamp(Math.round(value)) : min)}
          className={`rounded-xl bg-surface text-center font-semibold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-brand ${
            large ? "w-32 py-2 text-3xl" : "w-16 py-2 text-base"
          }`}
        />
        <span className="text-sm text-muted">{unit}</span>
      </label>
      <button
        type="button"
        aria-label={`Increase ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + step))}
        className={button}
      >
        <Icon name="plus" size={18} />
      </button>
    </div>
  );
}
