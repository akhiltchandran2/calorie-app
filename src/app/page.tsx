"use client";
import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { compressImage } from "@/lib/image";
import { useUpdateAvailable } from "@/lib/useAppUpdate";
import Login from "@/components/Login";
import Review from "@/components/Review";
import Today from "@/components/screens/Today";
import Me from "@/components/screens/Me";
import TabBar from "@/components/ui/TabBar";
import Toast from "@/components/ui/Toast";
import Sheet from "@/components/ui/Sheet";
import Icon from "@/components/ui/Icon";
import Camera from "@/components/capture/Camera";
import type { MealType } from "@/components/ui/types";

type ReviewState = { photo: Blob | null; mealType?: MealType };

export default function Page() {
  const [session, setSession] = useState<Session | null | undefined>(undefined),
    [tab, setTab] = useState<"today" | "me">("today"),
    [review, setReview] = useState<ReviewState | null>(null),
    [cameraOpen, setCameraOpen] = useState(false),
    [captureMenuOpen, setCaptureMenuOpen] = useState(false),
    [toast, setToast] = useState<string | null>(null),
    [refresh, setRefresh] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null),
    galleryRef = useRef<HTMLInputElement>(null),
    mealTypeRef = useRef<MealType | undefined>(undefined);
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
  // Reload into a new deploy automatically, but never while a meal is being
  // reviewed: that would throw away an unsaved photo and edits.
  const updateAvailable = useUpdateAvailable();
  useEffect(() => {
    if (updateAvailable && !review) window.location.reload();
  }, [updateAvailable, review]);
  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setReview({ photo: await compressImage(file), mealType: mealTypeRef.current });
    } catch {
      setToast("Could not read that photo. Try another.");
    }
  }
  const snap = (mealType?: MealType) => {
    mealTypeRef.current = mealType;
    setCameraOpen(true);
  };
  const onCameraPhoto = async (photo: Blob) => {
    setCameraOpen(false);
    try {
      setReview({
        photo: await compressImage(new File([photo], "meal-photo.jpg", { type: photo.type || "image/jpeg" })),
        mealType: mealTypeRef.current,
      });
    } catch {
      setToast("Could not read that photo. Try another.");
    }
  };
  // The splash (layout.tsx) covers the screen until the session is known.
  if (session === undefined) return null;
  if (!session) return <Login />;
  if (review)
    return (
      <Review
        photo={review.photo}
        mealType={review.mealType}
        onClose={(saved, kcal) => {
          setReview(null);
          if (saved) {
            setRefresh((v) => v + 1);
            setToast(`Logged! ${Math.round(kcal ?? 0)} kcal`);
            navigator.vibrate?.(15);
          }
        }}
      />
    );
  return (
    <div className="flex min-h-screen flex-col">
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
      {tab === "today" ? (
        <Today
          key={refresh}
          onSnap={snap}
          onType={(mealType) => setReview({ photo: null, mealType })}
          onAddMeal={() => setCaptureMenuOpen(true)}
          onOpenMe={() => setTab("me")}
          celebrate={refresh > 0}
        />
      ) : (
        <Me />
      )}
      {!cameraOpen && <TabBar tab={tab} onTab={setTab} onCamera={() => setCaptureMenuOpen(true)} />}
      <Sheet open={captureMenuOpen} onClose={() => setCaptureMenuOpen(false)} title="Add a meal">
        <div className="grid gap-2">
          <button
            className="flex min-h-[60px] items-center gap-4 rounded-2xl bg-surface-2 px-4 text-left font-bold"
            onClick={() => {
              setCaptureMenuOpen(false);
              snap();
            }}
          >
            <Icon name="camera" />
            Take photo
          </button>
          <button
            className="flex min-h-[60px] items-center gap-4 rounded-2xl bg-surface-2 px-4 text-left font-bold"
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
            className="flex min-h-[60px] items-center gap-4 rounded-2xl bg-surface-2 px-4 text-left font-bold"
            onClick={() => {
              setCaptureMenuOpen(false);
              setReview({ photo: null });
            }}
          >
            <Icon name="pencil" />
            Type it
          </button>
        </div>
      </Sheet>
      {cameraOpen && (
        <Camera
          onClose={() => setCameraOpen(false)}
          onCapture={onCameraPhoto}
          onGallery={() => galleryRef.current?.click()}
          onFallback={() => fileRef.current?.click()}
        />
      )}
      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
