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

const SONG_CATEGORIES = [
  { id: "for-you", label: "For You" },
  { id: "trending", label: "Trending" },
  { id: "feels-good", label: "Feels Good" },
  { id: "relaxing", label: "Relaxing" },
  { id: "energetic", label: "Energetic" },
  { id: "romantic", label: "Romantic" },
  { id: "nostalgic", label: "Nostalgic" },
  { id: "indie", label: "Indie" },
] as const;

type SongCategoryId = (typeof SONG_CATEGORIES)[number]["id"];

/**
 * Instagram-Story-style slide-up song picker backed by `/api/songs/search`
 * (cached iTunes Search API proxy) with vibe categories and 30s audio previews.
 */
export default function SongPicker({
  selectedSong,
  onSelect,
  onClose,
}: SongPickerProps) {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] =
    useState<SongCategoryId>("for-you");
  const [results, setResults] = useState<SongSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const categoryCacheRef = useRef<
    Partial<Record<SongCategoryId, SongSearchResult[]>>
  >({});

  const isSearching = query.trim().length >= 2;

  function stopPreview() {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setPlayingTrackId(null);
  }

  // Stop preview audio when closing or unmounting.
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
        audio.src = "";
      }
    };
  }, []);

  // Fetch either live search (`?term=`) or the active vibe category (`?category=`).
  useEffect(() => {
    const trimmed = query.trim();

    if (trimmed.length < 2) {
      const cached = categoryCacheRef.current[activeCategory];
      if (cached) {
        setResults(cached);
        setError(null);
        setLoading(false);
        return;
      }

      const controller = new AbortController();
      setLoading(true);
      setError(null);

      fetch(`/api/songs/search?category=${encodeURIComponent(activeCategory)}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("Unable to load suggestions right now.");
          const data = (await res.json()) as { results: SongSearchResult[] };
          const list = data.results ?? [];
          categoryCacheRef.current[activeCategory] = list;
          setResults(list);
        })
        .catch((err: Error) => {
          if (err.name !== "AbortError") {
            setError("Could not load song suggestions. Try again.");
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });

      return () => controller.abort();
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
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, activeCategory]);

  function handleSelectCategory(id: SongCategoryId) {
    if (id === activeCategory && !query) return;
    stopPreview();
    setQuery("");
    setActiveCategory(id);
  }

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
    stopPreview();
    onSelect({
      trackId: track.trackId,
      title: track.title,
      artist: track.artist,
      artworkUrl: track.artworkUrl,
      previewUrl: track.previewUrl,
    });
    onClose();
  }

  const activeCategoryLabel =
    SONG_CATEGORIES.find((c) => c.id === activeCategory)?.label ?? "For You";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-stone-950/50 backdrop-blur-sm sm:items-center sm:p-4"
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
            <h3 className="text-base font-semibold">Add a 30s Song Clip</h3>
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

        {/* Search Input + Instagram-Style Vibe Pills */}
        <div
          className="space-y-3 border-b px-5 py-3"
          style={{ borderColor: "var(--border-warm)" }}
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--ink-muted)" }}
            />
            <input
              type="search"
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

          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {SONG_CATEGORIES.map((category) => {
              const active = !isSearching && activeCategory === category.id;
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => handleSelectCategory(category.id)}
                  className="shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition"
                  style={
                    active
                      ? {
                          backgroundColor: "var(--accent-primary)",
                          borderColor: "var(--accent-primary)",
                          color: "var(--accent-contrast)",
                        }
                      : {
                          backgroundColor: "var(--surface-card)",
                          borderColor: "var(--border-warm)",
                          color: "var(--ink-muted)",
                        }
                  }
                >
                  {category.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results */}
        <div className="no-scrollbar flex-1 overflow-y-auto px-3 py-2">
          {!isSearching && !loading && !error && results.length > 0 && (
            <p
              className="px-2 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-wider"
              style={{ color: "var(--ink-muted)" }}
            >
              {activeCategory === "for-you"
                ? "Popular Bollywood & Hollywood Mix"
                : `${activeCategoryLabel} Suggestions`}
            </p>
          )}

          {loading && (
            <div
              className="flex items-center justify-center gap-2 py-10 text-sm"
              style={{ color: "var(--ink-muted)" }}
            >
              <Loader2 className="h-4 w-4 animate-spin" />
              {isSearching
                ? "Searching iTunes..."
                : `Loading ${activeCategoryLabel}...`}
            </div>
          )}

          {error && (
            <p className="py-8 text-center text-sm text-rose-600">{error}</p>
          )}

          {!loading && !error && results.length === 0 && (
            <p
              className="py-10 text-center text-sm"
              style={{ color: "var(--ink-muted)" }}
            >
              {isSearching
                ? `No songs found for "${query.trim()}".`
                : "No suggestions available right now."}
            </p>
          )}

          <ul className="space-y-1">
            {results.map((track) => {
              const isPlaying = playingTrackId === track.trackId;
              const isSelected = selectedSong?.trackId === track.trackId;

              return (
                <li
                  key={track.trackId}
                  className="flex items-center gap-3 rounded-2xl p-2 transition hover:bg-black/5 dark:hover:bg-white/5"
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
                    <p
                      className="truncate text-sm font-medium"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {track.title}
                    </p>
                    <p
                      className="truncate text-xs"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {track.artist}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleChoose(track)}
                    className="shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition hover:opacity-90"
                    style={
                      isSelected
                        ? {
                            backgroundColor: "var(--accent-primary)",
                            borderColor: "var(--accent-primary)",
                            color: "var(--accent-contrast)",
                          }
                        : {
                            backgroundColor: "var(--surface-card)",
                            borderColor: "var(--border-warm)",
                            color: "var(--ink-primary)",
                          }
                    }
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
