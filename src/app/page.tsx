"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { ownSession } from "@/lib/session";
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
import BarcodeScanner from "@/components/BarcodeScanner";
import SavedMeals from "@/components/SavedMeals";
import MenuScan from "@/components/MenuScan";
import type { MealType } from "@/components/ui/types";
import { getGoals, getMeals, type Meal } from "@/lib/data";
import { totals } from "@/lib/nutrition";
import { applyFood } from "@/lib/foods";
import { toDraft, type DraftItem } from "@/lib/nutrition";
import { getQueued, queuePhoto, removeQueued, saveQueuedAnalysis, type QueuedPhoto } from "@/lib/offline";
import { analyzePhoto, AnalysisError } from "@/lib/analyze";
import { flushPendingDeletes } from "@/lib/undo";
import { lockScroll } from "@/lib/scrollLock";
import type { Analysis } from "@/lib/nutrition";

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
  day?: string; // YYYY-MM-DD from a saved photo; else the day open on Today
  queuedId?: string; // queued photo to drop from the queue once logged
  analysis?: Analysis; // already analysed in the background
};
type Overlay = "barcode" | "saved" | "menu" | null;

const MENU_BUTTON = "flex min-h-[60px] items-center gap-4 rounded-2xl bg-surface-2 px-4 text-left font-bold";

const SCREEN_SHOWN = "flex flex-1 flex-col",
  SCREEN_HIDDEN = "invisible absolute inset-x-0 top-0 h-0 overflow-hidden";

// "2 meals ready to review · 1 photo waiting to be analysed"
function queueText(queued: QueuedPhoto[]) {
  const ready = queued.filter((q) => q.analysis).length,
    waiting = queued.length - ready;
  const parts = [
    ready && (ready === 1 ? "1 meal ready to review" : `${ready} meals ready to review`),
    waiting &&
      (waiting === 1 ? "1 photo waiting to be analysed" : `${waiting} photos waiting to be analysed`),
  ].filter(Boolean);
  return parts.join(" · ");
}

async function notifyReady(body: string) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const registration = await navigator.serviceWorker?.getRegistration();
    await registration?.showNotification("Snap & Track", { body, tag: "queued-meals", data: { url: "/" } });
  } catch {
    // Notifications are a bonus; the snackbar and queue bar still show it.
  }
}

export default function Page() {
  const [session, setSession] = useState<Session | null | undefined>(undefined),
    [tab, setTab] = useState<"today" | "me">("today"),
    [review, setReview] = useState<ReviewState | null>(null),
    [cameraOpen, setCameraOpen] = useState(false),
    [captureMenuOpen, setCaptureMenuOpen] = useState(false),
    // The day open on the Today screen; new meals default to it.
    [viewDay, setViewDay] = useState<string | undefined>(undefined),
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
  // The worker shows meal reminders and lets the app open offline (public/sw.js).
  useEffect(() => {
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, []);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      void ownSession();
    });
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
  // Photos taken offline, or whose analysis failed (no connection, busy AI),
  // wait in IndexedDB. They are analysed in the background when the app
  // opens, comes back online or returns to the foreground. The user is told
  // when meals are ready to review; nothing is logged without them.
  const processingRef = useRef(false);
  const remindedAtRef = useRef(0);
  const reviewQueuedIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    reviewQueuedIdRef.current = review?.queuedId;
  }, [review]);
  useEffect(() => {
    if (!session) return;
    const process = async () => {
      const items = await getQueued();
      setQueued(items);
      if (processingRef.current || !navigator.onLine) return;
      processingRef.current = true;
      let ready = 0;
      try {
        for (const item of items) {
          if (!item.blob || item.analysis || item.id === reviewQueuedIdRef.current) continue;
          try {
            await saveQueuedAnalysis(item, await analyzePhoto(item.blob));
            ready++;
          } catch (e) {
            // Still offline or the AI is still busy: stop and try next time.
            if (e instanceof AnalysisError && e.retryable) break;
          }
        }
      } finally {
        processingRef.current = false;
      }
      const latest = await getQueued();
      setQueued(latest);
      const total = latest.filter((q) => q.analysis).length;
      // Say so when photos were just analysed, and remind about meals still
      // waiting when the app opens again (at most every 10 minutes).
      if (ready === 0 && (total === 0 || Date.now() - remindedAtRef.current < 10 * 60_000)) return;
      remindedAtRef.current = Date.now();
      const message =
        ready > 0
          ? ready === 1
            ? "A saved photo has been analysed. Review it to log the meal."
            : `${ready} saved photos have been analysed. Review them to log the meals.`
          : total === 1
            ? "A meal from a saved photo is ready to review and log."
            : `${total} meals from saved photos are ready to review and log.`;
      snack(message, {
        kind: "info",
        duration: null,
        action: {
          label: "Review",
          onClick: () =>
            void getQueued().then((items) => {
              const next = items.find((q) => q.analysis);
              if (next) openQueued(next);
            }),
        },
      });
      // Closed or switched away while it finished: also post a notification,
      // if notifications are allowed (Settings > Reminders).
      if (ready > 0 && document.visibilityState === "hidden") void notifyReady(message);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void process();
    };
    void process();
    window.addEventListener("online", process);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", process);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session, refresh]);
  // A new deploy is announced in the snackbar with an Update button. If the
  // user ignores it, it applies itself the next time the app goes to the
  // background. Never while a meal is being reviewed: that would throw away
  // an unsaved photo and edits.
  const updateAvailable = useUpdateAvailable();
  const reviewingRef = useRef(false);
  const updateShownRef = useRef(false);
  // Keep the app behind the Review layer still while it is open.
  const reviewing = !!review;
  useEffect(() => (reviewing ? lockScroll() : undefined), [reviewing]);
  // Resolves a pull to refresh once Today has its new data.
  const pullDone = useRef<(() => void) | null>(null);
  const onTodayLoaded = useCallback(() => {
    pullDone.current?.();
    pullDone.current = null;
  }, []);
  const cameraOpenRef = useRef(false);
  useEffect(() => {
    cameraOpenRef.current = cameraOpen;
  }, [cameraOpen]);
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
      // Not while the camera is open (a reload would throw the shot away), and only
      // after any delete waiting on Undo has reached the server.
      if (document.visibilityState !== "hidden" || reviewingRef.current || cameraOpenRef.current) return;
      void flushPendingDeletes().then(() => {
        if (document.visibilityState === "hidden") window.location.reload();
      });
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [updateAvailable]);
  // Opens a queued photo in Review, with its saved analysis if it has one.
  function openQueued(item: QueuedPhoto) {
    mealTypeRef.current = item.mealType as MealType | undefined;
    setReview({
      photo: item.blob,
      mealType: mealTypeRef.current,
      day: item.day,
      queuedId: item.id,
      analysis: item.analysis,
    });
  }
  // Offline: keep the photo for later instead of failing the analysis.
  async function reviewPhoto(photo: Blob) {
    if (!navigator.onLine) {
      await queuePhoto(photo, mealTypeRef.current, viewDay);
      setQueued(await getQueued());
      snack(
        "You're offline. Photo saved. The app will analyse it when you're back online and let you know.",
        {
          kind: "info",
        },
      );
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
  // Review opens on top of the app instead of replacing it, so Today keeps its day,
  // scroll and data underneath. Cancelling costs nothing; saving reloads quietly.
  const reviewLayer = review && (
    <div className="fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-background">
      <Review
        photo={review.photo}
        day={review.day ?? viewDay}
        mealType={review.mealType}
        editMeal={review.editMeal}
        prefill={review.prefill}
        analysis={review.analysis}
        saveKey={review.queuedId}
        onSaveForLater={async (day) => {
          if (!review.photo) return false;
          if (review.queuedId) return true;
          const id = await queuePhoto(review.photo, review.mealType, day);
          if (!id) return false;
          setReview((r) => (r ? { ...r, queuedId: id } : r));
          setQueued(await getQueued());
          return true;
        }}
        onDiscard={
          review.queuedId
            ? () => {
                const id = review.queuedId!;
                setReview(null);
                void removeQueued(id).then(async () => setQueued(await getQueued()));
                snack("Saved photo discarded. Nothing was logged.", { kind: "info" });
              }
            : undefined
        }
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
    </div>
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
      <div className="contents" inert={!!review} aria-hidden={review ? true : undefined}>
        <PullToRefresh
          onRefresh={async () => {
            // Remount the screen so it reloads everything (and replays its count-up).
            // On Today the spinner stays until the new data is in, so it doesn't stop
            // while the skeletons are still showing.
            const loaded =
              tab === "today"
                ? new Promise<void>((resolve) => {
                    pullDone.current = resolve;
                    setTimeout(resolve, 8000); // never hang the spinner
                  })
                : Promise.resolve();
            setPulls((n) => n + 1);
            await Promise.all([loaded, getQueued().then(setQueued)]);
          }}
        >
          {/* The hidden screen stays mounted but takes no space. visibility, not
            display:none, so its appear animations don't replay when shown. */}
          <div className={tab === "today" ? SCREEN_SHOWN : SCREEN_HIDDEN} inert={tab !== "today"}>
            <Today
              key={pulls}
              reloadToken={refresh}
              initialDay={viewDay}
              onLoaded={onTodayLoaded}
              onLogFood={(food) =>
                setReview({
                  photo: null,
                  mealType: mealTypeRef.current,
                  prefill: {
                    title: food.name,
                    items: [toDraft({ ...food, box: null, confidence: 0.5 }, "manual")],
                  },
                })
              }
              active={tab === "today"}
              onSnap={snap}
              onType={(mealType) => setReview({ photo: null, mealType })}
              onAddMeal={() => setCaptureMenuOpen(true)}
              onDayChange={setViewDay}
              onOpenMe={() => switchTab("me")}
              onEditMeal={(meal) => setReview({ photo: null, editMeal: meal })}
              celebrate={refresh}
            />
          </div>
          <div className={tab === "me" ? SCREEN_SHOWN : SCREEN_HIDDEN} inert={tab !== "me"}>
            <Me key={`${refresh}-${pulls}`} />
          </div>
        </PullToRefresh>
      </div>
      {reviewLayer}
      {queued.length > 0 && !cameraOpen && !review && (
        <button
          onClick={() => openQueued(queued.find((q) => q.analysis) ?? queued[0])}
          className="fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-left text-[var(--ink-fg)] shadow-lg"
        >
          <Icon name="image" />
          <span className="flex-1 text-sm">{queueText(queued)}</span>
          <span className="text-sm font-semibold">Review</span>
        </button>
      )}
      {!cameraOpen && !review && (
        <TabBar tab={tab} onTab={switchTab} onCamera={() => setCaptureMenuOpen(true)} />
      )}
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
            Type or say it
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
