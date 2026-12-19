"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Loader2, Music2, Pause, Play, Search, X } from "lucide-react";
import type { MemorySong, SongSearchResult } from "@/types/memory";

interface SongPickerProps {
  selectedSong: MemorySong | null;
  onSelect: (song: MemorySong) => void;
  onClose: () => void;
}

const DEBOUNCE_MS = 350;

/**
 * Instagram-Story-style slide-up song picker backed by `/api/songs/search`
 * (cached iTunes Search API proxy) with inline 30-second audio previews.
 */
export default function SongPicker({
  selectedSong,
  onSelect,
  onClose,
}: SongPickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SongSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Stop preview audio when closing or unmounting. The element is captured
  // inside the effect so the cleanup does not read a ref that may have changed.
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
        audio.src = "";
      }
    };
  }, []);

  // Debounced search against `/api/songs/search`.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/songs/search?term=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          throw new Error("Unable to search songs right now.");
        }
        const data = (await res.json()) as { results: SongSearchResult[] };
        setResults(data.results ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError("Could not load song previews. Try again.");
        }
      } finally {
        setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function togglePreview(track: SongSearchResult) {
    const audio = audioRef.current;
    if (!audio) return;

    if (playingTrackId === track.trackId) {
      audio.pause();
      setPlayingTrackId(null);
      return;
    }

    audio.src = track.previewUrl;
    void audio
      .play()
      .then(() => setPlayingTrackId(track.trackId))
      .catch(() => setPlayingTrackId(null));
  }

  function handleChoose(track: SongSearchResult) {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    onSelect({
      trackId: track.trackId,
      title: track.title,
      artist: track.artist,
      artworkUrl: track.artworkUrl,
      previewUrl: track.previewUrl,
    });
    onClose();
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-stone-950/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 30, stiffness: 320 }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl"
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
            <Music2
              className="h-5 w-5"
              style={{ color: "var(--accent-primary)" }}
            />
            <h3 className="text-base font-semibold">
              Add a 30s Song Clip
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close song picker"
            className="rounded-full p-1.5 transition hover:opacity-80"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search Input */}
        <div
          className="border-b px-5 py-3"
          style={{ borderColor: "var(--border-warm)" }}
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--ink-muted)" }}
            />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search songs, artists, or albums..."
              className="w-full rounded-xl border py-2.5 pr-4 pl-10 text-sm outline-none transition"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-warm)",
                color: "var(--ink-primary)",
              }}
            />
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto px-3 py-2">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Searching iTunes...
            </div>
          )}

          {error && (
            <p className="py-8 text-center text-sm text-rose-600">{error}</p>
          )}

          {!loading && !error && query.trim().length < 2 && (
            <p className="py-10 text-center text-sm text-stone-400">
              Type at least 2 characters to search 30-second song clips.
            </p>
          )}

          {!loading &&
            !error &&
            query.trim().length >= 2 &&
            results.length === 0 && (
              <p className="py-10 text-center text-sm text-stone-400">
                No songs found for &ldquo;{query.trim()}&rdquo;.
              </p>
            )}

          <ul className="space-y-1">
            {results.map((track) => {
              const isPlaying = playingTrackId === track.trackId;
              const isSelected = selectedSong?.trackId === track.trackId;

              return (
                <li
                  key={track.trackId}
                  className="flex items-center gap-3 rounded-2xl p-2 transition hover:bg-stone-50"
                >
                  <button
                    type="button"
                    onClick={() => togglePreview(track)}
                    aria-label={isPlaying ? "Pause preview" : "Play preview"}
                    className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-stone-200"
                  >
                    {/* Remote iTunes artwork; kept as <img> to avoid a remote image optimisation hop. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={track.artworkUrl}
                      alt={track.title}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-white">
                      {isPlaying ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="h-4 w-4 fill-current" />
                      )}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleChoose(track)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-medium text-stone-900">
                      {track.title}
                    </p>
                    <p className="truncate text-xs text-stone-500">
                      {track.artist}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleChoose(track)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      isSelected
                        ? "bg-stone-900 text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    {isSelected ? (
                      <span className="inline-flex items-center gap-1">
                        <Check className="h-3.5 w-3.5" /> Added
                      </span>
                    ) : (
                      "Select"
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Hidden lazy audio element for 30s previews */}
        <audio
          ref={audioRef}
          preload="none"
          onEnded={() => setPlayingTrackId(null)}
        />
      </motion.div>
    </motion.div>
  );
}
