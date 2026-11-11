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
import type { MealType } from "@/components/ui/types";

type ReviewState = { photo: Blob | null; mealType?: MealType };

export default function Page() {
  const [session, setSession] = useState<Session | null | undefined>(undefined),
    [tab, setTab] = useState<"today" | "me">("today"),
    [review, setReview] = useState<ReviewState | null>(null),
    [toast, setToast] = useState<string | null>(null),
    [refresh, setRefresh] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null),
    mealTypeRef = useRef<MealType | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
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
    fileRef.current?.click();
  };
  if (session === undefined)
    return (
      <main className="flex flex-1 items-center justify-center text-4xl" aria-busy="true">
        <span className="fade-up" aria-label="Loading">
          🍽️
        </span>
      </main>
    );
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
      {tab === "today" ? (
        <Today
          key={refresh}
          onSnap={snap}
          onType={(mealType) => setReview({ photo: null, mealType })}
          celebrate={refresh > 0}
        />
      ) : (
        <Me />
      )}
      <TabBar tab={tab} onTab={setTab} onCamera={() => snap()} />
      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
