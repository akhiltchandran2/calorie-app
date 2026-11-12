"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/ui/Icon";
import { feedback, play } from "@/lib/feedback";
import { lockScroll } from "@/lib/scrollLock";

export default function Camera({
  onCapture,
  onClose,
  onGallery,
  onFallback,
}: {
  onCapture: (photo: Blob) => void;
  onClose: () => void;
  onGallery: () => void;
  onFallback: () => void;
}) {
  useEffect(() => lockScroll(), []); // keep the page behind still
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [error, setError] = useState(false);
  const [torch, setTorch] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        setTorchAvailable("torch" in (track.getCapabilities?.() ?? {}));
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch {
        if (!cancelled) setError(true);
      }
    }
    start();
    return () => {
      cancelled = true;
      stopCamera();
      setPhotoUrl((url) => {
        if (url) URL.revokeObjectURL(url);
        return null;
      });
    };
  }, [facingMode, stopCamera]);

  async function flipCamera() {
    stopCamera();
    setTorch(false);
    setTorchAvailable(false);
    setFacingMode((mode) => (mode === "environment" ? "user" : "environment"));
  }

  async function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) return;
    feedback("shutter", 20);
    stopCamera();
    setPhoto(blob);
    setPhotoUrl(URL.createObjectURL(blob));
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torch;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setTorchAvailable(false);
    }
  }

  function retake() {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
    setPhoto(null);
    setError(false);
    setTorchAvailable(false);
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode }, audio: false })
      .then((stream) => {
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        setTorchAvailable("torch" in (track.getCapabilities?.() ?? {}));
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch(() => setError(true));
  }

  return (
    <main
      className="fixed inset-0 z-50 flex min-h-[100dvh] flex-col overflow-hidden bg-[#120f0d] text-white"
      aria-label="Meal camera"
    >
      {photoUrl ? (
        // Cover, like the viewfinder, so the frozen frame matches what was framed.
        <img src={photoUrl} alt="Captured meal" className="absolute inset-0 h-full w-full object-cover" />
      ) : !error ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
        />
      ) : null}
      <div
        className={`absolute inset-0 ${photo ? "bg-gradient-to-t from-black/60 via-transparent to-black/30" : "bg-black/20"}`}
      />
      <header className="relative z-10 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <button
          onClick={onClose}
          aria-label="Close camera"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/20 text-white shadow-sm backdrop-blur-xl"
        >
          <Icon name="close" />
        </button>
        {torchAvailable && !photo && (
          <button
            onClick={toggleTorch}
            aria-label={torch ? "Turn flash off" : "Turn flash on"}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white/20 text-white shadow-sm backdrop-blur-xl"
          >
            <Icon name="flash" />
          </button>
        )}
      </header>
      <section className="relative z-10 flex flex-1 flex-col items-center justify-center px-7 text-center">
        {error ? (
          <div className="max-w-xs rounded-3xl bg-black/55 p-6 backdrop-blur-sm">
            <p className="mb-2 text-xl font-extrabold">Camera unavailable</p>
            <p className="mb-5 text-sm text-white/80">Open your camera or choose a photo to log this meal.</p>
            <button className="min-h-11 rounded-full bg-white px-5 font-bold text-black" onClick={onFallback}>
              Use device camera
            </button>
          </div>
        ) : photo ? null : (
          <>
            <div className="mb-4 rounded-full bg-black/35 px-4 py-2 text-sm font-semibold backdrop-blur-md">
              Include a fork or hand for scale
            </div>
            <div className="relative aspect-square w-full max-w-[330px]">
              <span className="absolute -left-px -top-px h-9 w-9 rounded-tl-[2rem] border-l-[3px] border-t-[3px] border-white" />
              <span className="absolute -right-px -top-px h-9 w-9 rounded-tr-[2rem] border-r-[3px] border-t-[3px] border-white" />
              <span className="absolute -bottom-px -left-px h-9 w-9 rounded-bl-[2rem] border-b-[3px] border-l-[3px] border-white" />
              <span className="absolute -bottom-px -right-px h-9 w-9 rounded-br-[2rem] border-b-[3px] border-r-[3px] border-white" />
            </div>
          </>
        )}
      </section>
      {photo && (
        // Bottom row, in thumb reach. Use photo is the bigger, primary action.
        <footer className="relative z-10 mx-auto flex w-full max-w-lg gap-3 px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4">
          <button
            onClick={retake}
            className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-white/20 font-bold text-white backdrop-blur-xl"
          >
            <Icon name="refresh" size={20} />
            Retake
          </button>
          <button
            onClick={() => {
              play("pop");
              onCapture(photo);
            }}
            className="flex min-h-14 flex-[1.6] items-center justify-center gap-2 rounded-full bg-white font-extrabold text-black shadow-lg"
          >
            <Icon name="check" size={20} />
            Use photo
          </button>
        </footer>
      )}
      {!photo && !error && (
        <footer className="relative z-10 flex items-center justify-center gap-12 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4">
          <button
            onClick={onGallery}
            aria-label="Choose from gallery"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white/20 text-white shadow-sm backdrop-blur-xl"
          >
            <Icon name="image" />
          </button>
          <button
            onClick={capture}
            aria-label="Take photo"
            className="flex h-[76px] w-[76px] items-center justify-center rounded-full border-[5px] border-white bg-white/20"
          >
            <span className="h-14 w-14 rounded-full bg-white" />
          </button>
          <button
            onClick={flipCamera}
            aria-label="Flip camera"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white/20 text-white shadow-sm backdrop-blur-xl"
          >
            <Icon name="flip" />
          </button>
        </footer>
      )}
    </main>
  );
}
