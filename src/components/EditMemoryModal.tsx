"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin,
  Clock,
  Music2,
  X,
  Loader2,
  Check,
  LocateFixed,
  ExternalLink,
  Link2,
} from "lucide-react";
import { buildGoogleMapsUrl, detectCurrentLocation } from "@/lib/geocoding";
import {
  MOOD_OPTIONS,
  type Memory,
  type MemoryLocation,
  type MemorySong,
  type Mood,
} from "@/types/memory";

const SongPicker = dynamic(() => import("@/components/SongPicker"), {
  ssr: false,
});

interface EditMemoryModalProps {
  memory: Memory | null;
  onClose: () => void;
  onUpdated: (memory: Memory) => void;
}

function toLocalDateTimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function EditMemoryModal({
  memory,
  onClose,
  onUpdated,
}: EditMemoryModalProps) {
  const [thoughts, setThoughts] = useState("");
  const [capturedAtLocal, setCapturedAtLocal] = useState("");
  const [location, setLocation] = useState<MemoryLocation>({ label: "" });
  const [mapsLinkInput, setMapsLinkInput] = useState("");
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [locationHint, setLocationHint] = useState<string | null>(null);
  const [mood, setMood] = useState<Mood | null>(null);
  const [song, setSong] = useState<MemorySong | null>(null);
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!memory) return;
    setThoughts(memory.thoughts ?? "");
    const d = new Date(memory.capturedAt);
    setCapturedAtLocal(
      toLocalDateTimeValue(Number.isNaN(d.getTime()) ? new Date() : d),
    );
    setLocation(memory.location ?? { label: "" });
    setMapsLinkInput(memory.location?.mapsUrl ?? "");
    setLocationHint(null);
    setMood(memory.mood ?? null);
    setSong(memory.song ?? null);
    setSongPickerOpen(false);
    setError(null);
  }, [memory]);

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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!memory || saving) return;

    setSaving(true);
    setError(null);

    try {
      const capturedDate = capturedAtLocal
        ? new Date(capturedAtLocal)
        : new Date(memory.capturedAt);
      const capturedAt = Number.isNaN(capturedDate.getTime())
        ? memory.capturedAt
        : capturedDate.toISOString();

      const trimmedLabel = location.label.trim();
      const trimmedMapsUrl = mapsLinkInput.trim();
      const nextLocation: MemoryLocation | null = trimmedLabel
        ? {
            label: trimmedLabel,
            lat: location.lat,
            lng: location.lng,
            mapsUrl:
              trimmedMapsUrl ||
              buildGoogleMapsUrl({
                label: trimmedLabel,
                lat: location.lat,
                lng: location.lng,
              }) ||
              undefined,
          }
        : null;

      const res = await fetch(`/api/memories/${memory.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          thoughts: thoughts.trim(),
          capturedAt,
          location: nextLocation,
          mood,
          song,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not update memory.");
      }

      onUpdated(data as Memory);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save changes.",
      );
    } finally {
      setSaving(false);
    }
  }

  const previewMapsUrl = buildGoogleMapsUrl({
    label: location.label,
    lat: location.lat,
    lng: location.lng,
    mapsUrl: mapsLinkInput.trim() || undefined,
  });

  return (
    <AnimatePresence>
      {memory && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) onClose();
          }}
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl"
            style={{
              backgroundColor: "var(--surface-card)",
              borderColor: "var(--border-warm)",
              color: "var(--ink-primary)",
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: "var(--border-warm)" }}
            >
              <div>
                <h2 className="font-serif text-lg font-medium">Edit Memory</h2>
                <p
                  className="text-xs"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Update thoughts, date, place, mood, or song
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                aria-label="Close edit memory"
                className="flex h-9 w-9 items-center justify-center rounded-full border transition hover:opacity-80"
                style={{ borderColor: "var(--border-warm)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Form */}
            <form
              onSubmit={handleSubmit}
              className="flex-1 space-y-5 overflow-y-auto px-5 py-5"
            >
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300"
                >
                  {error}
                </div>
              )}

              {/* Thoughts */}
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-thoughts"
                  className="text-xs font-medium uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Thoughts
                </label>
                <textarea
                  id="edit-thoughts"
                  rows={4}
                  maxLength={2000}
                  value={thoughts}
                  onChange={(e) => setThoughts(e.target.value)}
                  placeholder="Write what you want to remember..."
                  className="w-full resize-y rounded-2xl border px-4 py-3 text-base leading-relaxed outline-none transition focus:ring-2"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border-warm)",
                    fontFamily: "var(--font-diary)",
                  }}
                />
              </div>

              {/* Date & Time */}
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-captured-at"
                  className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Date & Time
                </label>
                <input
                  id="edit-captured-at"
                  type="datetime-local"
                  value={capturedAtLocal}
                  onChange={(e) => setCapturedAtLocal(e.target.value)}
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border-warm)",
                  }}
                />
              </div>

              {/* Location */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="edit-location-label"
                    className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Location
                  </label>
                  <div className="flex items-center gap-2">
                    {location.label && (
                      <button
                        type="button"
                        onClick={() => {
                          setLocation({ label: "" });
                          setMapsLinkInput("");
                        }}
                        className="text-xs underline opacity-75 hover:opacity-100"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void runLocationDetection()}
                      disabled={detectingLoc}
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition hover:opacity-80 disabled:opacity-50"
                      style={{ borderColor: "var(--border-warm)" }}
                    >
                      {detectingLoc ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <LocateFixed className="h-3 w-3" />
                      )}
                      Detect
                    </button>
                  </div>
                </div>

                <input
                  id="edit-location-label"
                  type="text"
                  maxLength={140}
                  value={location.label}
                  onChange={(e) =>
                    setLocation((prev) => ({ ...prev, label: e.target.value }))
                  }
                  placeholder="e.g. Marine Drive, Mumbai"
                  className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:ring-2"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border-warm)",
                  }}
                />

                <div className="relative">
                  <Link2
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                    style={{ color: "var(--ink-muted)" }}
                  />
                  <input
                    type="url"
                    value={mapsLinkInput}
                    onChange={(e) => setMapsLinkInput(e.target.value)}
                    placeholder="Optional Google Maps URL"
                    className="w-full rounded-xl border py-2 pl-9 pr-3.5 text-xs outline-none transition focus:ring-2"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border-warm)",
                    }}
                  />
                </div>

                {previewMapsUrl && (
                  <a
                    href={previewMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium underline opacity-80 hover:opacity-100"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    Preview on Google Maps
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}

                {locationHint && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    {locationHint}
                  </p>
                )}
              </div>

              {/* Mood */}
              <div className="space-y-2">
                <span
                  className="block text-xs font-medium uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Mood
                </span>
                <div className="flex flex-wrap gap-2">
                  {MOOD_OPTIONS.map((option) => {
                    const selected = mood === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setMood(selected ? null : option)}
                        className="inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition"
                        style={
                          selected
                            ? {
                                backgroundColor: "var(--accent-primary)",
                                borderColor: "var(--accent-primary)",
                                color: "var(--accent-contrast)",
                              }
                            : {
                                backgroundColor: "var(--surface-elevated)",
                                borderColor: "var(--border-warm)",
                                color: "var(--ink-primary)",
                              }
                        }
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Song */}
              <div className="space-y-2">
                <span
                  className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <Music2 className="h-3.5 w-3.5" />
                  Song
                </span>

                {song ? (
                  <div
                    className="flex items-center justify-between gap-3 rounded-2xl border p-2.5"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border-warm)",
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {song.artworkUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={song.artworkUrl}
                          alt={song.title}
                          className="h-10 w-10 shrink-0 rounded-lg object-cover"
                        />
                      )}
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
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSongPickerOpen((v) => !v)}
                        className="rounded-full border px-2.5 py-1 text-xs font-medium transition hover:opacity-80"
                        style={{ borderColor: "var(--border-warm)" }}
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => setSong(null)}
                        aria-label="Remove song"
                        className="flex h-7 w-7 items-center justify-center rounded-full border transition hover:opacity-80"
                        style={{ borderColor: "var(--border-warm)" }}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSongPickerOpen((v) => !v)}
                    className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition hover:opacity-80"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border-warm)",
                    }}
                  >
                    <Music2 className="h-3.5 w-3.5" />
                    {songPickerOpen ? "Hide song search" : "Add a song"}
                  </button>
                )}

                {songPickerOpen && (
                  <div className="pt-1">
                    <SongPicker
                      selectedSong={song}
                      onClose={() => setSongPickerOpen(false)}
                      onSelect={(picked) => {
                        setSong(picked);
                        setSongPickerOpen(false);
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Save / Cancel */}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="rounded-full border px-4 py-2 text-xs font-medium transition hover:opacity-80"
                  style={{ borderColor: "var(--border-warm)" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-medium shadow-sm transition hover:opacity-90 disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--accent-primary)",
                    color: "var(--accent-contrast)",
                  }}
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
