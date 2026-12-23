"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import {
  Camera,
  ImagePlus,
  MapPin,
  Clock,
  Music2,
  X,
  Loader2,
  Sparkles,
  Check,
  LocateFixed,
  ExternalLink,
  Link2,
} from "lucide-react";
import {
  processImageForUpload,
  type ProcessedImageResult,
} from "@/lib/imageCodec";
import { saveToPictureCache } from "@/lib/pictureCache";
import { buildGoogleMapsUrl, detectCurrentLocation } from "@/lib/geocoding";
import {
  MOOD_OPTIONS,
  type Memory,
  type MemoryLocation,
  type MemorySong,
  type Mood,
} from "@/types/memory";

// Lazy-load SongPicker so it is only downloaded when the user taps "Add a song"
const SongPicker = dynamic(() => import("@/components/SongPicker"), {
  ssr: false,
});

interface CaptureSheetProps {
  open: boolean;
  onClose: () => void;
  onCreated: (memory: Memory) => void;
}

/** Format a Date to `YYYY-MM-DDTHH:mm` for `<input type="datetime-local">`. */
function toLocalDateTimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Dynamically loaded Quick Capture bottom sheet.
 *
 * Designed for <15-second capture on the go:
 * - Direct mobile camera (`capture="environment"`) or gallery upload
 * - Client-side adaptive WebP compression, blurDataUrl, palette & SHA-256 hash
 * - Reliable server-proxied reverse geocoding + automatic Google Maps link
 * - Editable place name & optional custom Google Maps URL
 * - Auto-growing thought input, mood pills, and Instagram-Story-style SongPicker
 */
export function CaptureSheet({ open, onClose, onCreated }: CaptureSheetProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [encoded, setEncoded] = useState<ProcessedImageResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [encoding, setEncoding] = useState(false);

  const [thoughts, setThoughts] = useState("");
  const [capturedAtLocal, setCapturedAtLocal] = useState(() =>
    toLocalDateTimeValue(new Date()),
  );
  const [location, setLocation] = useState<MemoryLocation>({ label: "" });
  const [mapsLinkInput, setMapsLinkInput] = useState("");
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [locationHint, setLocationHint] = useState<string | null>(null);

  const [mood, setMood] = useState<Mood | null>(null);
  const [song, setSong] = useState<MemorySong | null>(null);
  const [songPickerOpen, setSongPickerOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runLocationDetection = useCallback(async () => {
    setDetectingLoc(true);
    setLocationHint(null);
    const result = await detectCurrentLocation();
    setDetectingLoc(false);

    if (result.location.label) {
      setLocation(result.location);
      setMapsLinkInput(result.location.mapsUrl ?? "");
    }
    if (result.error) {
      setLocationHint(result.error);
    }
  }, []);

  // Reset date & auto-detect location each time the sheet opens
  useEffect(() => {
    if (!open) return;

    setCapturedAtLocal(toLocalDateTimeValue(new Date()));
    setError(null);
    void runLocationDetection();
  }, [open, runLocationDetection]);

  // Revoke temporary preview Object URL on cleanup
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function resetForm() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setEncoded(null);
    setPreviewUrl(null);
    setThoughts("");
    setLocation({ label: "" });
    setMapsLinkInput("");
    setLocationHint(null);
    setMood(null);
    setSong(null);
    setError(null);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    setEncoding(true);
    try {
      const result = await processImageForUpload(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(result.previewUrl);
      setEncoded(result);
    } catch {
      setError("Could not process that photo. Please try another image.");
    } finally {
      setEncoding(false);
    }
  }

  // Live preview of the Google Maps link that will be saved with this memory.
  const effectiveMapsUrl = buildGoogleMapsUrl({
    label: location.label,
    lat: location.lat,
    lng: location.lng,
    mapsUrl: mapsLinkInput.trim() || undefined,
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!encoded) {
      setError("Add a photo first to capture this memory.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      // 1. Upsert encoded image into Bucket 2 (`picture_blobs`), deduplicated by SHA-256 hash
      const picRes = await fetch("/api/pictures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(encoded.picture),
      });

      if (!picRes.ok) {
        const errData = (await picRes.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errData.error || "Failed to upload picture");
      }

      // Warm local IndexedDB cache immediately so the new card renders with zero DB read
      await saveToPictureCache(encoded.picture);

      // 2. Insert lightweight metadata into Bucket 1 (`memories`)
      const capturedDate = new Date(capturedAtLocal);
      const trimmedLabel = location.label.trim();
      const computedMapsUrl = buildGoogleMapsUrl({
        label: trimmedLabel,
        lat: location.lat,
        lng: location.lng,
        mapsUrl: mapsLinkInput.trim() || undefined,
      });

      const locationPayload: MemoryLocation | undefined = trimmedLabel
        ? {
            label: trimmedLabel,
            lat: location.lat,
            lng: location.lng,
            mapsUrl: computedMapsUrl ?? undefined,
          }
        : undefined;

      const memRes = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pictureHash: encoded.picture.hash,
          blurDataUrl: encoded.blurDataUrl,
          thoughts: thoughts.trim(),
          capturedAt: Number.isNaN(capturedDate.getTime())
            ? new Date().toISOString()
            : capturedDate.toISOString(),
          location: locationPayload,
          song,
          palette: encoded.palette,
          mood,
        }),
      });

      if (!memRes.ok) {
        const errData = (await memRes.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errData.error || "Failed to save memory");
      }

      const memory = (await memRes.json()) as Memory;
      onCreated(memory);
      resetForm();
      onClose();
    } catch (err) {
      setError((err as Error).message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={onClose}
          >
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl"
              style={{
                backgroundColor: "var(--surface-bg)",
                borderColor: "var(--border-warm)",
                color: "var(--ink-primary)",
              }}
            >
              {/* Header */}
              <div
                className="flex items-center justify-between border-b px-5 py-4"
                style={{ borderColor: "var(--border-warm)" }}
              >
                <div className="flex items-center gap-2">
                  <Sparkles
                    className="h-4 w-4"
                    style={{ color: "var(--accent-primary)" }}
                  />
                  <h2 className="font-serif text-lg font-medium">
                    New Keepsake
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close capture sheet"
                  className="rounded-full p-1.5 transition hover:opacity-80"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Hidden file inputs for direct camera & gallery */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              <form
                onSubmit={handleSubmit}
                className="flex-1 space-y-5 overflow-y-auto px-5 py-5"
              >
                {/* Photo Picker / Preview */}
                {previewUrl && encoded ? (
                  <div className="relative overflow-hidden rounded-2xl bg-stone-900 shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewUrl}
                      alt="Selected memory preview"
                      className="max-h-72 w-full object-cover"
                    />
                    <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                      <span
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-white/50"
                        style={{ backgroundColor: encoded.palette.dominant }}
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full ring-1 ring-white/50"
                        style={{ backgroundColor: encoded.palette.accent }}
                      />
                      <span>
                        {(encoded.picture.sizeBytes / 1024).toFixed(0)} KB ·{" "}
                        {encoded.picture.width}×{encoded.picture.height}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="absolute right-3 top-3 rounded-full bg-black/55 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition hover:bg-black/75"
                    >
                      Change photo
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={encoding}
                      onClick={() => cameraInputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed py-8 transition hover:opacity-90"
                      style={{
                        backgroundColor: "var(--surface-card)",
                        borderColor: "var(--border-warm)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      {encoding ? (
                        <Loader2 className="h-6 w-6 animate-spin" />
                      ) : (
                        <Camera
                          className="h-6 w-6"
                          style={{ color: "var(--accent-primary)" }}
                        />
                      )}
                      <span className="text-xs font-medium">Take Photo</span>
                    </button>

                    <button
                      type="button"
                      disabled={encoding}
                      onClick={() => galleryInputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed py-8 transition hover:opacity-90"
                      style={{
                        backgroundColor: "var(--surface-card)",
                        borderColor: "var(--border-warm)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      {encoding ? (
                        <Loader2 className="h-6 w-6 animate-spin" />
                      ) : (
                        <ImagePlus
                          className="h-6 w-6"
                          style={{ color: "var(--accent-primary)" }}
                        />
                      )}
                      <span className="text-xs font-medium">
                        Choose from Gallery
                      </span>
                    </button>
                  </div>
                )}

                {/* Thoughts Input */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="thoughts"
                      className="block text-xs font-medium uppercase tracking-wider"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Thoughts{" "}
                      <span className="normal-case">(optional)</span>
                    </label>
                    <span
                      aria-live="polite"
                      className="text-[11px] tabular-nums"
                      style={{
                        color:
                          thoughts.length >= 1800
                            ? "#e11d48"
                            : "var(--ink-muted)",
                      }}
                    >
                      {thoughts.length} / 2000
                    </span>
                  </div>
                  <textarea
                    id="thoughts"
                    rows={3}
                    maxLength={2000}
                    value={thoughts}
                    onChange={(e) => setThoughts(e.target.value)}
                    placeholder="What made this moment worth keeping?"
                    className="w-full resize-none rounded-2xl border px-4 py-3 text-base outline-none transition"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                      color: "var(--ink-primary)",
                      fontFamily: "var(--font-diary)",
                    }}
                  />
                </div>

                {/* Auto Date/Time & Location with Google Maps Link */}
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="location-label"
                          className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          <MapPin className="h-3 w-3" />
                          Place
                        </label>
                        <button
                          type="button"
                          onClick={() => void runLocationDetection()}
                          disabled={detectingLoc}
                          className="inline-flex items-center gap-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-50"
                          style={{ color: "var(--accent-primary)" }}
                        >
                          {detectingLoc ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <LocateFixed className="h-3 w-3" />
                          )}
                          {detectingLoc ? "Locating..." : "Detect"}
                        </button>
                      </div>
                      <input
                        id="location-label"
                        type="text"
                        maxLength={160}
                        placeholder="e.g., Indiranagar, Bengaluru"
                        value={location.label}
                        onChange={(e) => {
                          const nextLabel = e.target.value;
                          setLocation((prev) => ({
                            ...prev,
                            label: nextLabel,
                            // Clear stale GPS coordinates if the user types a different place
                            lat: undefined,
                            lng: undefined,
                          }));
                        }}
                        className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition"
                        style={{
                          backgroundColor: "var(--surface-card)",
                          borderColor: "var(--border-warm)",
                          color: "var(--ink-primary)",
                        }}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="captured-at"
                        className="mb-1.5 flex items-center gap-1 text-xs font-medium uppercase tracking-wider"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <Clock className="h-3 w-3" />
                        Date &amp; Time
                      </label>
                      <input
                        id="captured-at"
                        type="datetime-local"
                        value={capturedAtLocal}
                        onChange={(e) => setCapturedAtLocal(e.target.value)}
                        className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition"
                        style={{
                          backgroundColor: "var(--surface-card)",
                          borderColor: "var(--border-warm)",
                          color: "var(--ink-primary)",
                        }}
                      />
                    </div>
                  </div>

                  {/* Google Maps Link (auto-generated or custom paste) */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="maps-url"
                        className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <Link2 className="h-3 w-3" />
                        Google Maps Link
                      </label>
                      {effectiveMapsUrl && (
                        <a
                          href={effectiveMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
                          style={{ color: "var(--accent-primary)" }}
                        >
                          <span>Preview in Maps</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <input
                      id="maps-url"
                      type="url"
                      maxLength={500}
                      placeholder="Auto-generated from place or paste a Google Maps URL"
                      value={mapsLinkInput}
                      onChange={(e) => setMapsLinkInput(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2 text-xs outline-none transition"
                      style={{
                        backgroundColor: "var(--surface-card)",
                        borderColor: "var(--border-warm)",
                        color: "var(--ink-primary)",
                      }}
                    />
                    {locationHint && (
                      <p
                        className="mt-1 text-[11px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {locationHint}
                      </p>
                    )}
                  </div>
                </div>

                {/* Mood Selector */}
                <div>
                  <span
                    className="mb-2 block text-xs font-medium uppercase tracking-wider"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Mood (Optional)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {MOOD_OPTIONS.map((item) => {
                      const active = mood === item;
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setMood(active ? null : item)}
                          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition"
                          style={{
                            backgroundColor: active
                              ? "var(--accent-primary)"
                              : "var(--surface-card)",
                            borderColor: active
                              ? "var(--accent-primary)"
                              : "var(--border-warm)",
                            color: active
                              ? "var(--accent-contrast)"
                              : "var(--ink-primary)",
                          }}
                        >
                          <span>{item}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Song Attachment Pill */}
                <div>
                  <span
                    className="mb-2 block text-xs font-medium uppercase tracking-wider"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Soundtrack (30s Clip)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSongPickerOpen(true)}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition hover:opacity-90"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                    }}
                  >
                    {song ? (
                      <div className="flex min-w-0 items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={song.artworkUrl}
                          alt={song.title}
                          className="h-9 w-9 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {song.title}
                          </p>
                          <p
                            className="truncate text-xs"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            {song.artist}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="flex items-center gap-2.5 text-sm"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <Music2
                          className="h-4 w-4"
                          style={{ color: "var(--accent-primary)" }}
                        />
                        <span>Add a song to this memory...</span>
                      </div>
                    )}
                    <span
                      className="shrink-0 text-xs font-medium"
                      style={{ color: "var(--accent-primary)" }}
                    >
                      {song ? "Change" : "Search"}
                    </span>
                  </button>
                </div>

                {error && (
                  <p className="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600">
                    {error}
                  </p>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={saving || encoding || !encoded}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-medium shadow-sm transition hover:opacity-95 active:scale-[0.99] disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent-primary)",
                    color: "var(--accent-contrast)",
                  }}
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving Keepsake...
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" />
                      Save Memory
                    </>
                  )}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {songPickerOpen && (
        <SongPicker
          selectedSong={song}
          onSelect={(chosen) => {
            setSong(chosen);
            setSongPickerOpen(false);
          }}
          onClose={() => setSongPickerOpen(false)}
        />
      )}
    </>
  );
}
