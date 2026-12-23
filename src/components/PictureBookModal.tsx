"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { motion, AnimatePresence, type PanInfo } from "framer-motion";
import {
  X,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Calendar,
  Volume2,
  VolumeX,
  Trash2,
  Loader2,
  ExternalLink,
  Play,
  Pause,
  Download,
  Pencil,
} from "lucide-react";
import { buildGoogleMapsUrl } from "@/lib/geocoding";
import { downloadMemoryCard } from "@/lib/exportDiary";
import {
  acquirePictureBlobUrl,
  releasePictureBlobUrl,
} from "@/lib/pictureCache";
import type { Memory } from "@/types/memory";

interface PictureBookModalProps {
  memories: Memory[];
  activeIndex: number | null;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
  onDeleted: (id: string) => void;
  onEdit?: (memory: Memory) => void;
  /** When true, playback starts automatically each time the book is opened. */
  autoPlayOnOpen?: boolean;
}

/** How long each spread stays on screen during a slideshow, in ms. */
const SLIDESHOW_INTERVAL_MS = 4500;

/** Format full date & time for the Picture Book spread header. */
function formatFullDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Full-screen Picture Book viewer.
 *
 * Features:
 * - Dynamic slow-moving ambient gradient derived from the active photo's `palette`
 * - Spring-physics horizontal swipe & keyboard navigation between memories
 * - Clickable Google Maps location link
 * - Lazy-loaded 30-second song clip (`preload="none"`) with rotating vinyl disc,
 *   animated equalizer bars, and smooth fade-in/out on page turns
 * - Reference-counted Blob URL decoding & cleanup
 * - Delete memory action with backend orphan picture cleanup
 */
export function PictureBookModal({
  memories,
  activeIndex,
  onChangeIndex,
  onClose,
  onDeleted,
  onEdit,
  autoPlayOnOpen = false,
}: PictureBookModalProps) {
  const isOpen = activeIndex !== null && memories[activeIndex] !== undefined;
  const activeMemory = isOpen ? memories[activeIndex] : null;

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [direction, setDirection] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isSlideshow, setIsSlideshow] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeTimerRef = useRef<number | null>(null);

  const hasPrev = isOpen && activeIndex > 0;
  const hasNext = isOpen && activeIndex < memories.length - 1;

  const goPrev = useCallback(() => {
    if (!hasPrev || activeIndex === null) return;
    setIsSlideshow(false);
    setDirection(-1);
    onChangeIndex(activeIndex - 1);
  }, [hasPrev, activeIndex, onChangeIndex]);

  const goNext = useCallback(() => {
    if (!hasNext || activeIndex === null) return;
    setIsSlideshow(false);
    setDirection(1);
    onChangeIndex(activeIndex + 1);
  }, [hasNext, activeIndex, onChangeIndex]);

  const toggleSlideshow = useCallback(() => {
    setIsSlideshow((prev) => !prev);
  }, []);

  // Start (or stop) the slideshow whenever the book opens/closes.
  useEffect(() => {
    if (isOpen && autoPlayOnOpen) {
      setIsSlideshow(memories.length > 1);
    }
    if (!isOpen) {
      setIsSlideshow(false);
      setDownloadError(null);
    }
    // Only react to open/close transitions, not every slide change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, autoPlayOnOpen]);

  // Slideshow autoplay: advance on a timer, looping back to the first memory.
  // Manual navigation (arrows, keys, swipe) pauses playback via goPrev/goNext.
  useEffect(() => {
    if (!isSlideshow || !isOpen || activeIndex === null) return;
    if (memories.length < 2) {
      setIsSlideshow(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setDirection(1);
      onChangeIndex(
        activeIndex >= memories.length - 1 ? 0 : activeIndex + 1,
      );
    }, SLIDESHOW_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [isSlideshow, isOpen, activeIndex, memories.length, onChangeIndex]);

  async function handleDownloadCard() {
    if (!activeMemory || downloadingCard) return;
    setDownloadingCard(true);
    setDownloadError(null);
    try {
      await downloadMemoryCard(activeMemory);
    } catch {
      setDownloadError("Could not render this card. Please try again.");
    } finally {
      setDownloadingCard(false);
    }
  }

  // Keyboard navigation (Escape, ArrowLeft, ArrowRight, Space = slideshow)
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") goPrev();
      if (e.key === "ArrowRight") goNext();
      if (
        e.key === " " &&
        !(e.target instanceof HTMLButtonElement) &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        toggleSlideshow();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, goPrev, goNext, toggleSlideshow]);

  // Acquire & release decoded Blob URL for the active memory
  useEffect(() => {
    if (!activeMemory) {
      setBlobUrl(null);
      setImageLoaded(false);
      return;
    }

    let cancelled = false;
    let acquired = false;
    setImageLoaded(false);

    acquirePictureBlobUrl(activeMemory.pictureHash).then((url) => {
      if (cancelled) {
        if (url) releasePictureBlobUrl(activeMemory.pictureHash);
        return;
      }
      if (url) {
        acquired = true;
        setBlobUrl(url);
      }
    });

    return () => {
      cancelled = true;
      if (acquired) {
        releasePictureBlobUrl(activeMemory.pictureHash);
      }
    };
  }, [activeMemory]);

  // Preload & decode adjacent slides so slideshow/swipe transitions are instant
  useEffect(() => {
    if (!isOpen || activeIndex === null || memories.length < 2) return;
    const nextIdx = activeIndex >= memories.length - 1 ? 0 : activeIndex + 1;
    const prevIdx = activeIndex > 0 ? activeIndex - 1 : null;
    const hashes = Array.from(
      new Set(
        [memories[nextIdx]?.pictureHash, prevIdx !== null ? memories[prevIdx]?.pictureHash : null].filter(
          (h): h is string => Boolean(h && h !== activeMemory?.pictureHash),
        ),
      ),
    );
    if (hashes.length === 0) return;

    let cancelled = false;
    const acquiredHashes: string[] = [];

    for (const hash of hashes) {
      acquirePictureBlobUrl(hash).then((url) => {
        if (cancelled) {
          if (url) releasePictureBlobUrl(hash);
          return;
        }
        if (url) {
          acquiredHashes.push(hash);
          const pre = new Image();
          pre.src = url;
          pre.decode().catch(() => {});
        }
      });
    }

    return () => {
      cancelled = true;
      for (const hash of acquiredHashes) {
        releasePictureBlobUrl(hash);
      }
    };
  }, [isOpen, activeIndex, memories, activeMemory?.pictureHash]);

  // Smooth audio fade-in & playback when switching memories
  useEffect(() => {
    const audio = audioRef.current;
    if (fadeTimerRef.current) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }

    if (!audio || !activeMemory?.song?.previewUrl || isMuted) {
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
      }
      setIsPlaying(false);
      return;
    }

    audio.src = activeMemory.song.previewUrl;
    audio.volume = 0;
    audio.currentTime = 0;

    audio
      .play()
      .then(() => {
        setIsPlaying(true);
        fadeTimerRef.current = window.setInterval(() => {
          if (!audio) return;
          if (audio.volume < 0.85) {
            audio.volume = Math.min(0.9, audio.volume + 0.15);
          } else if (fadeTimerRef.current) {
            window.clearInterval(fadeTimerRef.current);
            fadeTimerRef.current = null;
          }
        }, 100);
      })
      .catch(() => {
        setIsPlaying(false);
      });

    return () => {
      if (fadeTimerRef.current) {
        window.clearInterval(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
      audio.pause();
    };
  }, [activeMemory?.id, activeMemory?.song?.previewUrl, isMuted]);

  function toggleAudio() {
    const audio = audioRef.current;
    if (!audio || !activeMemory?.song?.previewUrl) return;

    if (isPlaying && !isMuted) {
      audio.pause();
      setIsMuted(true);
      setIsPlaying(false);
    } else {
      setIsMuted(false);
      if (!audio.src) {
        audio.src = activeMemory.song.previewUrl;
      }
      audio.volume = 0.9;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }

  function handleDragEnd(
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) {
    if (info.offset.x < -60 && hasNext) {
      goNext();
    } else if (info.offset.x > 60 && hasPrev) {
      goPrev();
    }
  }

  async function handleDelete() {
    if (!activeMemory || deleting) return;
    const confirmed = window.confirm(
      "Delete this memory? If no other memory uses this photo, its storage will be reclaimed.",
    );
    if (!confirmed) return;

    setDeleting(true);
    try {
      const res = await fetch(`/api/memories/${activeMemory.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onDeleted(activeMemory.id);
      }
    } finally {
      setDeleting(false);
    }
  }

  const moodLabel = activeMemory?.mood ?? null;
  const mapsUrl = activeMemory ? buildGoogleMapsUrl(activeMemory.location) : null;

  return (
    <AnimatePresence>
      {isOpen && activeMemory && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-stone-950 text-white"
        >
          {/* Lazy audio element (`preload="none"`) */}
          <audio
            ref={audioRef}
            preload="none"
            loop
            onEnded={() => setIsPlaying(false)}
          />

          {/* Dynamic Ambient Gradient Background derived from photo palette */}
          <motion.div
            key={`bg-${activeMemory.id}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            aria-hidden
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div
              className="absolute inset-0 opacity-75"
              style={{
                background: `radial-gradient(circle at 25% 25%, ${activeMemory.palette.accent}, transparent 60%), radial-gradient(circle at 75% 75%, ${activeMemory.palette.dominant}, #0c0a09 75%)`,
              }}
            />
            <div className="absolute inset-0 bg-black/35" />
          </motion.div>

          {/* Top Bar */}
          <header className="relative z-20 flex items-center justify-between px-4 py-4 sm:px-6">
            <div className="flex items-center gap-2 text-xs font-medium text-white/75">
              <span>
                {(activeIndex ?? 0) + 1} / {memories.length}
              </span>
              {moodLabel && (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 capitalize text-white backdrop-blur-md">
                  {moodLabel}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSlideshow}
                disabled={memories.length < 2}
                aria-label={isSlideshow ? "Pause slideshow" : "Play slideshow"}
                title={
                  isSlideshow
                    ? "Pause slideshow (Space)"
                    : "Play slideshow (Space)"
                }
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 backdrop-blur-md transition hover:bg-white/25 hover:text-white disabled:opacity-40"
              >
                {isSlideshow ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadCard}
                disabled={downloadingCard}
                aria-label="Download this memory as a card image"
                title="Download card image (PNG)"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 backdrop-blur-md transition hover:bg-white/25 hover:text-white disabled:opacity-50"
              >
                {downloadingCard ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
              </button>

              {onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setIsSlideshow(false);
                    onEdit(activeMemory);
                  }}
                  aria-label="Edit memory"
                  title="Edit memory details"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 backdrop-blur-md transition hover:bg-white/25 hover:text-white"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                aria-label="Delete memory"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 backdrop-blur-md transition hover:bg-rose-500/80 hover:text-white disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Picture Book"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </header>

          {/* Slideshow progress segments */}
          {memories.length > 1 && memories.length <= 60 && (
            <div
              aria-hidden
              className="relative z-20 flex gap-1 px-4 pb-1 sm:px-6"
            >
              {memories.map((m, i) => {
                const isPast = i < (activeIndex ?? 0);
                const isCurrent = i === activeIndex;
                return (
                  <span
                    key={m.id}
                    className="h-1 flex-1 overflow-hidden rounded-full bg-white/15"
                  >
                    {isCurrent && isSlideshow ? (
                      <motion.span
                        key={`slide-${activeIndex}`}
                        className="block h-full w-full origin-left rounded-full bg-amber-200 will-change-transform"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: SLIDESHOW_INTERVAL_MS / 1000,
                          ease: "linear",
                        }}
                      />
                    ) : (
                      <span
                        className={`block h-full rounded-full ${
                          isPast || isCurrent ? "bg-white/70" : "bg-transparent"
                        }`}
                      />
                    )}
                  </span>
                );
              })}
            </div>
          )}

          {downloadError && (
            <p
              role="alert"
              className="relative z-20 mx-4 mt-1 rounded-xl bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-100 sm:mx-6"
            >
              {downloadError}
            </p>
          )}

          {/* Main Picture Book Spread */}
          <div className="relative z-10 flex flex-1 items-center justify-center px-4 pb-6 sm:px-12">
            {/* Desktop Prev / Next Arrows (hidden during slideshow) */}
            {hasPrev && !isSlideshow && (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous memory"
                className="hidden sm:flex absolute left-5 z-20 h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md transition hover:bg-white/25"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}
            {hasNext && !isSlideshow && (
              <button
                type="button"
                onClick={goNext}
                aria-label="Next memory"
                className="hidden sm:flex absolute right-5 z-20 h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md transition hover:bg-white/25"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}

            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
              <motion.article
                key={activeMemory.id}
                custom={direction}
                initial={{ opacity: 0, x: direction >= 0 ? "18%" : "-18%" }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction >= 0 ? "-18%" : "18%" }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.18}
                onDragEnd={handleDragEnd}
                className="paper-page relative grid max-h-[84dvh] w-full max-w-5xl grid-cols-1 overflow-y-auto overflow-x-hidden rounded-md shadow-[0_30px_80px_-20px_rgba(0,0,0,0.75)] will-change-transform md:grid-cols-2"
              >
                {/* Centre fold between the two pages */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-1/2 hidden w-24 -translate-x-1/2 bg-gradient-to-r from-transparent via-[#5a3c23]/25 to-transparent md:block"
                />

                {/* Left Page: taped Polaroid */}
                <div className="flex items-center justify-center px-7 pb-3 pt-8 md:p-12">
                <div className="relative w-full -rotate-2 bg-[#fffefb] p-3 pb-3 shadow-[0_14px_34px_-10px_rgba(58,36,20,0.5)] md:p-4 md:pb-4">
                <span
                  aria-hidden
                  className="washi-tape absolute -top-3 left-1/2 z-10 h-7 w-28 -translate-x-1/2 rotate-2"
                  style={
                    { "--tape": activeMemory.palette.accent } as CSSProperties
                  }
                />
                <div
                  className="relative aspect-square max-h-[36dvh] w-full overflow-hidden md:max-h-[56dvh]"
                  style={{ backgroundColor: activeMemory.palette.dominant }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeMemory.blurDataUrl}
                    alt=""
                    aria-hidden
                    className="h-full w-full scale-110 object-cover blur-xl"
                  />
                  {blobUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={blobUrl}
                      alt={
                        activeMemory.thoughts ||
                        activeMemory.location?.label ||
                        "Keepsake memory"
                      }
                      onLoad={() => setImageLoaded(true)}
                      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
                        imageLoaded ? "opacity-100" : "opacity-0"
                      }`}
                    />
                  )}
                </div>
                <p
                  className="pt-3 text-center text-2xl leading-none text-[#3a2a20]"
                  style={{ fontFamily: "var(--font-hand)" }}
                >
                  {new Date(activeMemory.capturedAt).toLocaleDateString(
                    undefined,
                    { month: "long", day: "numeric", year: "numeric" },
                  )}
                </p>
                </div>
                </div>

                {/* Right Page: Story, Stamp & Music Pill */}
                <div className="flex flex-col justify-between p-6 md:p-12">
                  <div className="space-y-4">
                    <div className="space-y-2 text-xs text-[#7a6252]">
                      {activeMemory.location?.label &&
                        (mapsUrl ? (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#b85c3c]/30 bg-[#b85c3c]/10 px-3 py-1 font-medium text-[#8f4329] transition hover:bg-[#b85c3c]/20"
                          >
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                              {activeMemory.location.label}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
                          </a>
                        ) : (
                          <p className="inline-flex items-center gap-1.5 font-medium">
                            <MapPin className="h-3.5 w-3.5" />
                            {activeMemory.location.label}
                          </p>
                        ))}
                      <p className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatFullDate(activeMemory.capturedAt)}
                      </p>
                    </div>

                    <div className="scroll-hint max-h-40 overflow-y-auto pr-1 md:max-h-64">
                      {activeMemory.thoughts ? (
                        <p
                          className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xl leading-relaxed text-[#3a2a20] md:text-2xl"
                          style={{ fontFamily: "var(--font-diary)" }}
                        >
                          {activeMemory.thoughts}
                        </p>
                      ) : (
                        <p
                          className="text-lg italic text-[#8a7363]"
                          style={{ fontFamily: "var(--font-diary)" }}
                        >
                          A quiet moment captured in time.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Floating Glassmorphic Music Pill */}
                  {activeMemory.song && (
                    <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl bg-[#3a2a20] p-3 shadow-md">
                      <div className="flex min-w-0 items-center gap-3">
                        {/* Rotating Vinyl / Album Art */}
                        <div
                          className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-full ring-2 ring-white/25 ${
                            isPlaying ? "animate-spin-slow" : ""
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={activeMemory.song.artworkUrl}
                            alt={activeMemory.song.title}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-stone-900 ring-1 ring-white/40" />
                        </div>

                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {activeMemory.song.title}
                          </p>
                          <p className="truncate text-[11px] text-white/70">
                            {activeMemory.song.artist}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {isPlaying && (
                          <div
                            aria-hidden
                            className="flex h-4 items-end gap-0.5 px-1"
                          >
                            <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-amber-300" />
                            <span className="h-4 w-0.5 animate-bounce rounded-full bg-amber-300" />
                            <span className="h-2 w-0.5 animate-pulse rounded-full bg-amber-300" />
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={toggleAudio}
                          aria-label={isPlaying ? "Mute song" : "Play song"}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-stone-900 shadow-sm transition hover:bg-amber-100"
                        >
                          {isPlaying ? (
                            <Volume2 className="h-4 w-4" />
                          ) : (
                            <VolumeX className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </motion.article>
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
