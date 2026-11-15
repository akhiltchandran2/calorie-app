"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { compressImage } from "@/lib/image";
import { feedback } from "@/lib/feedback";
import { useUpdateAvailable } from "@/lib/useAppUpdate";
import Login from "@/components/Login";
import Review from "@/components/Review";
import Today from "@/components/screens/Today";
import Me from "@/components/screens/Me";
import TabBar from "@/components/ui/TabBar";
import Snackbar from "@/components/ui/Snackbar";
import PullToRefresh from "@/components/PullToRefresh";
import { snack, snackError } from "@/lib/snackbar";
import Sheet from "@/components/ui/Sheet";
import Icon from "@/components/ui/Icon";
import Camera from "@/components/capture/Camera";
import DescribeMeal from "@/components/DescribeMeal";
import BarcodeScanner from "@/components/BarcodeScanner";
import SavedMeals from "@/components/SavedMeals";
import MenuScan from "@/components/MenuScan";
import type { MealType } from "@/components/ui/types";
import { getGoals, getMeals, type Meal } from "@/lib/data";
import { totals } from "@/lib/nutrition";
import { applyFood } from "@/lib/foods";
import { toDraft, type DraftItem } from "@/lib/nutrition";
import { getQueued, queuePhoto, removeQueued, type QueuedPhoto } from "@/lib/offline";

// Calories and protein still left today, for ranking menu dishes.
async function remainingToday() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  try {
    const [goals, meals] = await Promise.all([getGoals(), getMeals(start, end)]);
    const eaten = totals(meals.flatMap((m) => m.meal_items));
    return {
      kcal: Math.max(0, goals.goal_kcal - eaten.kcal),
      protein_g: Math.max(0, goals.goal_protein_g - eaten.protein_g),
    };
  } catch {
    return { kcal: 0, protein_g: 0 };
  }
}

type ReviewState = {
  photo: Blob | null;
  mealType?: MealType;
  editMeal?: Meal;
  prefill?: { title: string; items: DraftItem[] };
  queuedId?: string; // offline photo to drop from the queue once logged
};
type Overlay = "describe" | "barcode" | "saved" | "menu" | null;

const MENU_BUTTON = "flex min-h-[60px] items-center gap-4 rounded-2xl bg-surface-2 px-4 text-left font-bold";

const SCREEN_SHOWN = "flex flex-1 flex-col",
  SCREEN_HIDDEN = "invisible absolute inset-x-0 top-0 h-0 overflow-hidden";

export default function Page() {
  const [session, setSession] = useState<Session | null | undefined>(undefined),
    [tab, setTab] = useState<"today" | "me">("today"),
    [review, setReview] = useState<ReviewState | null>(null),
    [cameraOpen, setCameraOpen] = useState(false),
    [captureMenuOpen, setCaptureMenuOpen] = useState(false),
    [overlay, setOverlay] = useState<Overlay>(null),
    [queued, setQueued] = useState<QueuedPhoto[]>([]),
    [refresh, setRefresh] = useState(0),
    [pulls, setPulls] = useState(0),
    [menuRemaining, setMenuRemaining] = useState({ kcal: 0, protein_g: 0 });
  const fileRef = useRef<HTMLInputElement>(null),
    galleryRef = useRef<HTMLInputElement>(null),
    mealTypeRef = useRef<MealType | undefined>(undefined);
  // Both screens stay mounted, so switching tabs keeps their data and state.
  // They share one scroll container, so each tab's scroll position is kept here.
  const tabScroll = useRef({ today: 0, me: 0 });
  const switchTab = (next: "today" | "me") => {
    const scroller = document.querySelector<HTMLElement>("[data-scroller]");
    if (scroller) tabScroll.current[tab] = scroller.scrollTop;
    setTab(next);
  };
  useLayoutEffect(() => {
    const scroller = document.querySelector<HTMLElement>("[data-scroller]");
    if (scroller) scroller.scrollTop = tabScroll.current[tab];
  }, [tab]);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  // Fade out the splash screen once we know whether the user is signed in.
  useEffect(() => {
    if (session === undefined) return;
    const splash = document.getElementById("splash");
    if (!splash) return;
    splash.dataset.done = ""; // hidden via CSS; React owns the node, so it stays in the DOM
  }, [session]);
  // "/?snap=1" (home screen Shortcut, manifest shortcut) opens the camera once signed in.
  useEffect(() => {
    if (!session) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("snap") !== "1") return;
    url.searchParams.delete("snap");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    const frame = requestAnimationFrame(() => setCameraOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [session]);
  // Photos taken offline wait in IndexedDB; check again whenever we come online.
  useEffect(() => {
    if (!session) return;
    const load = () => void getQueued().then(setQueued);
    load();
    window.addEventListener("online", load);
    return () => window.removeEventListener("online", load);
  }, [session, refresh]);
  // A new deploy is announced in the snackbar with an Update button. If the
  // user ignores it, it applies itself the next time the app goes to the
  // background. Never while a meal is being reviewed: that would throw away
  // an unsaved photo and edits.
  const updateAvailable = useUpdateAvailable();
  const reviewingRef = useRef(false);
  const updateShownRef = useRef(false);
  useEffect(() => {
    reviewingRef.current = !!review;
    if (!updateAvailable || review || updateShownRef.current) return;
    updateShownRef.current = true;
    snack("A new version of Snap & Track is ready.", {
      kind: "update",
      action: { label: "Update", onClick: () => window.location.reload() },
    });
  }, [updateAvailable, review]);
  useEffect(() => {
    if (!updateAvailable) return;
    const onHide = () => {
      if (document.visibilityState === "hidden" && !reviewingRef.current) window.location.reload();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [updateAvailable]);
  // Offline: keep the photo for later instead of failing the analysis.
  async function reviewPhoto(photo: Blob) {
    if (!navigator.onLine) {
      await queuePhoto(photo, mealTypeRef.current);
      setQueued(await getQueued());
      snack("You're offline. Photo saved; analyse it when you're back online.", { kind: "info" });
      return;
    }
    setReview({ photo, mealType: mealTypeRef.current });
  }
  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await reviewPhoto(await compressImage(file));
    } catch {
      snackError("Could not read that photo. Try another.");
    }
  }
  const logged = (kcal?: number) => {
    setRefresh((v) => v + 1);
    snack(`Logged! ${Math.round(kcal ?? 0)} kcal`);
    feedback("success", [12, 60, 18]);
  };
  const snap = (mealType?: MealType) => {
    mealTypeRef.current = mealType;
    setCameraOpen(true);
  };
  const onCameraPhoto = async (photo: Blob) => {
    setCameraOpen(false);
    try {
      await reviewPhoto(
        await compressImage(new File([photo], "meal-photo.jpg", { type: photo.type || "image/jpeg" })),
      );
    } catch {
      snackError("Could not read that photo. Try another.");
    }
  };
  // The splash (layout.tsx) covers the screen until the session is known.
  if (session === undefined) return null;
  if (!session)
    return (
      <>
        <Login />
        <Snackbar raised={false} />
      </>
    );
  if (review)
    return (
      <>
        <Review
          photo={review.photo}
          mealType={review.mealType}
          editMeal={review.editMeal}
          prefill={review.prefill}
          onClose={(saved, kcal) => {
            const { queuedId, editMeal } = review;
            setReview(null);
            if (!saved) return;
            if (queuedId) void removeQueued(queuedId);
            if (editMeal) {
              setRefresh((v) => v + 1);
              snack("Meal updated");
              feedback("success", 12);
            } else logged(kcal);
          }}
        />
        <Snackbar />
      </>
    );
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={onPhoto}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        onChange={onPhoto}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />
      <PullToRefresh
        onRefresh={async () => {
          // Remount the screen so it reloads everything (and replays its count-up).
          setPulls((n) => n + 1);
          setQueued(await getQueued());
        }}
      >
        {/* The hidden screen stays mounted but takes no space. visibility, not
            display:none, so its appear animations don't replay when shown. */}
        <div className={tab === "today" ? SCREEN_SHOWN : SCREEN_HIDDEN} inert={tab !== "today"}>
          <Today
            key={`${refresh}-${pulls}`}
            active={tab === "today"}
            onSnap={snap}
            onType={(mealType) => setReview({ photo: null, mealType })}
            onAddMeal={() => setCaptureMenuOpen(true)}
            onOpenMe={() => switchTab("me")}
            onEditMeal={(meal) => setReview({ photo: null, editMeal: meal })}
            celebrate={refresh > 0}
          />
        </div>
        <div className={tab === "me" ? SCREEN_SHOWN : SCREEN_HIDDEN} inert={tab !== "me"}>
          <Me key={`${refresh}-${pulls}`} />
        </div>
      </PullToRefresh>
      {queued.length > 0 && !cameraOpen && (
        <button
          onClick={() => {
            const next = queued[0];
            mealTypeRef.current = next.mealType as MealType | undefined;
            setReview({ photo: next.blob, mealType: mealTypeRef.current, queuedId: next.id });
          }}
          className="fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-left text-[var(--ink-fg)] shadow-lg"
        >
          <Icon name="image" />
          <span className="flex-1 text-sm">
            {queued.length === 1 ? "1 photo" : `${queued.length} photos`} waiting to be analysed
          </span>
          <span className="text-sm font-semibold">Review</span>
        </button>
      )}
      {!cameraOpen && <TabBar tab={tab} onTab={switchTab} onCamera={() => setCaptureMenuOpen(true)} />}
      <Sheet open={captureMenuOpen} onClose={() => setCaptureMenuOpen(false)} title="Add a meal">
        <div className="grid gap-2">
          <button
            className={MENU_BUTTON}
            onClick={() => {
              setCaptureMenuOpen(false);
              snap();
            }}
          >
            <Icon name="camera" />
            Take photo
          </button>
          <button
            className={MENU_BUTTON}
            onClick={() => {
              setCaptureMenuOpen(false);
              mealTypeRef.current = undefined; // don't reuse a meal type from an earlier snap
              galleryRef.current?.click();
            }}
          >
            <Icon name="image" />
            Choose from gallery
          </button>
          <button
            className={MENU_BUTTON}
            onClick={() => {
              setCaptureMenuOpen(false);
              setReview({ photo: null });
            }}
          >
            <Icon name="pencil" />
            Type it
          </button>
          <button
            className={MENU_BUTTON}
            onClick={() => {
              setCaptureMenuOpen(false);
              setOverlay("describe");
            }}
          >
            <Icon name="mic" />
            Describe or say it
          </button>
          <button
            className={MENU_BUTTON}
            onClick={() => {
              setCaptureMenuOpen(false);
              setOverlay("barcode");
            }}
          >
            <Icon name="barcode" />
            Scan a barcode
          </button>
          <button
            className={MENU_BUTTON}
            onClick={() => {
              setCaptureMenuOpen(false);
              setOverlay("saved");
            }}
          >
            <Icon name="star" />
            Saved meals
          </button>
          <button
            className={MENU_BUTTON}
            onClick={() => {
              setCaptureMenuOpen(false);
              setOverlay("menu");
              void remainingToday().then(setMenuRemaining);
            }}
          >
            <Icon name="meal" />
            Scan a restaurant menu
          </button>
        </div>
      </Sheet>
      <DescribeMeal
        open={overlay === "describe"}
        onClose={() => setOverlay(null)}
        onResult={(prefill) => {
          setOverlay(null);
          setReview({ photo: null, prefill });
        }}
      />
      <MenuScan
        open={overlay === "menu"}
        onClose={() => setOverlay(null)}
        remaining={menuRemaining}
        onPick={(prefill) => {
          setOverlay(null);
          setReview({ photo: null, prefill });
        }}
      />
      <SavedMeals
        open={overlay === "saved"}
        onClose={() => setOverlay(null)}
        onLogged={(kcal) => {
          setOverlay(null);
          logged(kcal);
        }}
      />
      {overlay === "barcode" && (
        <BarcodeScanner
          onClose={() => setOverlay(null)}
          onFound={(food) => {
            setOverlay(null);
            const blank = toDraft(
              {
                box: null,
                name: "",
                grams: 100,
                kcal: 0,
                protein_g: 0,
                carbs_g: 0,
                fat_g: 0,
                fiber_g: 0,
                sugar_g: 0,
                sodium_mg: 0,
                confidence: 1,
              },
              "barcode",
            );
            setReview({ photo: null, prefill: { title: food.name, items: [applyFood(blank, food)] } });
          }}
        />
      )}
      {cameraOpen && (
        <Camera
          onClose={() => setCameraOpen(false)}
          onCapture={onCameraPhoto}
          onGallery={() => galleryRef.current?.click()}
          onFallback={() => fileRef.current?.click()}
        />
      )}
      <Snackbar raised={!cameraOpen} />
    </div>
  );
}
