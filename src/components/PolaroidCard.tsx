"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion } from "framer-motion";
import { Download, ExternalLink, Loader2, MapPin, Music, X } from "lucide-react";
import { buildGoogleMapsUrl } from "@/lib/geocoding";
import { downloadMemoryCard } from "@/lib/exportDiary";
import {
  acquirePictureBlobUrl,
  releasePictureBlobUrl,
} from "@/lib/pictureCache";
import type { CardDesignId, DeckViewId, FontStyleId } from "@/lib/preferences";
import type { Memory } from "@/types/memory";

interface PolaroidCardProps {
  memory: Memory;
  index: number;
  cardDesign: CardDesignId;
  deckView: DeckViewId;
  fontStyle: FontStyleId;
  onSelect: (memory: Memory) => void;
}

const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

/**
 * Tactile memory card supporting 4 curated card designs (`polaroid`, `vintage`,
 * `filmstrip`, `minimal`), 4 deck layouts, custom journal typography, and
 * one-tap Google Maps location links.
 */
export default function PolaroidCard({
  memory,
  index,
  cardDesign,
  deckView,
  fontStyle,
  onSelect,
}: PolaroidCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadFailed, setDownloadFailed] = useState(false);

  // Viewport-gated lazy loading via IntersectionObserver.
  useEffect(() => {
    const node = cardRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Acquire Blob URL when near viewport and release on unmount.
  useEffect(() => {
    if (!isNearViewport) return;

    let cancelled = false;
    let acquired = false;

    void acquirePictureBlobUrl(memory.pictureHash).then((url) => {
      if (cancelled) {
        if (url) releasePictureBlobUrl(memory.pictureHash);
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
        releasePictureBlobUrl(memory.pictureHash);
      }
    };
  }, [isNearViewport, memory.pictureHash]);

  const isPolaroid = cardDesign === "polaroid";
  // Hand-placed look: each card gets a stable tilt and tape angle.
  const subtleTilt = isPolaroid
    ? [-1.6, 1.2, -0.7, 1.7, -1.1][index % 5]
    : cardDesign === "vintage"
      ? [-0.65, 0.55, -0.25][index % 3]
      : 0;

  const formattedDate = DATE_FORMATTER.format(new Date(memory.capturedAt));
  const mapsUrl = buildGoogleMapsUrl(memory.location);

  const isFilmstrip = cardDesign === "filmstrip";
  const isMinimal = cardDesign === "minimal";
  const isVintage = cardDesign === "vintage";
  const isCompact = deckView === "compact";
  const isEditorial = deckView === "editorial";

  const photoAspectClass = isEditorial
    ? "aspect-[16/10]"
    : isCompact
      ? "aspect-square"
      : deckView === "masonry"
        ? index % 2 === 0
          ? "aspect-[4/5]"
          : "aspect-[4/4]"
        : "aspect-[4/5]";

  const thoughtSizeClass =
    fontStyle === "handwritten"
      ? isCompact
        ? "text-base"
        : "text-xl"
      : fontStyle === "typewriter"
        ? "text-xs leading-relaxed"
        : isCompact
          ? "text-xs"
          : "text-sm leading-relaxed";

  return (
    <motion.div
      ref={cardRef}
      role="button"
      tabIndex={0}
      layoutId={`memory-card-${memory.id}`}
      onClick={() => onSelect(memory)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(memory);
        }
      }}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.4,
        delay: Math.min(index % 12, 6) * 0.04,
        ease: [0.22, 1, 0.36, 1],
      }}
      whileHover={{ y: -4, rotate: 0 }}
      whileTap={{ scale: 0.985 }}
      style={{
        rotate: subtleTilt,
        backgroundColor: isFilmstrip ? "#191512" : "var(--surface-card)",
        borderColor: isFilmstrip ? "#322923" : "var(--border-warm)",
        color: isFilmstrip ? "#F5ECE3" : "var(--ink-primary)",
      }}
      className={`group relative flex w-full cursor-pointer flex-col text-left transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 ${
        deckView === "masonry" ? "mb-6 break-inside-avoid" : ""
      } ${
        isMinimal
          ? "overflow-hidden rounded-3xl border shadow-sm hover:shadow-lg"
          : isFilmstrip
            ? "rounded-2xl border p-2.5 shadow-[0_14px_34px_-16px_rgba(20,14,10,0.45)]"
            : isVintage
              ? "rounded-xl border p-3 pb-4 shadow-[0_14px_32px_-16px_rgba(52,35,23,0.22)]"
              : `rounded-[3px] border shadow-[0_2px_4px_rgba(52,35,23,0.10),0_18px_34px_-14px_rgba(52,35,23,0.34)] hover:shadow-[0_3px_6px_rgba(52,35,23,0.12),0_28px_46px_-16px_rgba(52,35,23,0.42)] ${
                  isCompact ? "p-2 pb-4" : "p-3.5 pb-7"
                }`
      }`}
    >
      {/* Washi tape tinted from the photo's own palette */}
      {isPolaroid && (
        <span
          aria-hidden
          className={`washi-tape pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 ${
            isCompact ? "-top-2 h-4 w-14" : "-top-3 h-6 w-24"
          } ${index % 2 === 0 ? "rotate-2" : "-rotate-3"}`}
          style={{ "--tape": memory.palette.accent } as CSSProperties}
        />
      )}

      {/* Scrapbook decorative tape */}
      {isVintage && (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-2.5 left-1/2 z-10 h-5 w-14 -translate-x-1/2 -rotate-2 rounded-sm opacity-75 shadow-sm"
          style={{ backgroundColor: "var(--accent-soft)" }}
        />
      )}

      {/* 35mm Filmstrip sprocket header */}
      {isFilmstrip && (
        <div
          aria-hidden
          className="mb-2 flex items-center justify-between px-1 text-[9px] font-mono tracking-widest text-amber-300/75"
        >
          <span>KODAK 400</span>
          <div className="flex gap-1.5">
            <span className="h-1.5 w-2.5 rounded-[2px] bg-stone-700/90" />
            <span className="h-1.5 w-2.5 rounded-[2px] bg-stone-700/90" />
            <span className="h-1.5 w-2.5 rounded-[2px] bg-stone-700/90" />
          </div>
          <span>#{String(index + 1).padStart(2, "0")}</span>
        </div>
      )}

      {/* Photo Frame */}
      <div
        className={`relative w-full overflow-hidden ${photoAspectClass} ${
          isMinimal
            ? "rounded-none"
            : isVintage
              ? "rounded-md ring-1 ring-black/10"
              : "rounded-[2px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)]"
        }`}
        style={{
          background: `linear-gradient(135deg, ${memory.palette.dominant}, ${memory.palette.accent})`,
        }}
      >
        {memory.blurDataUrl && (
          // Data/blob URLs are already tiny and local; next/image optimisation does not apply.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={memory.blurDataUrl}
            alt=""
            aria-hidden
            className="absolute inset-0 h-full w-full scale-110 object-cover blur-xl"
          />
        )}

        {blobUrl && (
          // Blob URLs decoded on-device; next/image cannot optimise them.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={blobUrl}
            alt={memory.thoughts || "Diary memory photo"}
            onLoad={() => setImageLoaded(true)}
            className={`relative h-full w-full object-cover transition-opacity duration-500 ${
              imageLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        )}

        {/* Floating music badge */}
        {memory.song && (
          <div className="absolute right-2.5 bottom-2.5 flex max-w-[85%] items-center gap-1.5 rounded-full bg-stone-950/70 px-2.5 py-1 text-[11px] font-medium text-amber-50 backdrop-blur-md">
            <Music className="h-3 w-3 shrink-0 text-amber-300" />
            <span className="truncate">{memory.song.title}</span>
          </div>
        )}

        {/* Mood chip */}
        {memory.mood && (
          <div className="absolute top-2.5 left-2.5 rounded-full bg-black/45 px-2.5 py-0.5 text-[11px] font-medium capitalize text-amber-50 backdrop-blur-md">
            {memory.mood}
          </div>
        )}

        {/* Download card image (does not open the Picture Book) */}
        <button
          type="button"
          aria-label="Download this memory as a card image"
          title="Download card image (PNG)"
          disabled={downloading}
          onClick={(e) => {
            e.stopPropagation();
            if (downloading) return;
            setDownloading(true);
            setDownloadFailed(false);
            downloadMemoryCard(memory)
              .catch(() => {
                setDownloadFailed(true);
                window.setTimeout(() => setDownloadFailed(false), 2500);
              })
              .finally(() => setDownloading(false));
          }}
          onKeyDown={(e) => e.stopPropagation()}
          className="absolute top-2.5 right-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition hover:bg-black/70 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 disabled:opacity-60"
        >
          {downloading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : downloadFailed ? (
            <X className="h-3.5 w-3.5 text-rose-300" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Card Footer: Date, Google Maps Location Link & Thought Snippet */}
      <div
        className={
          isPolaroid
            ? "mt-4 flex flex-col-reverse gap-2 px-1 text-center"
            : `${isMinimal ? "p-3.5" : "mt-3 px-1"} space-y-1.5`
        }
      >
        <div
          className="flex items-center justify-between gap-2 text-[11px] font-medium"
          style={{ color: isFilmstrip ? "#B5A598" : "var(--ink-muted)" }}
        >
          <span className="shrink-0">{formattedDate}</span>

          {memory.location?.label &&
            (mapsUrl ? (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                title={`Open "${memory.location.label}" in Google Maps`}
                className="inline-flex min-w-0 items-center gap-1 rounded-full px-1.5 py-0.5 transition hover:underline"
                style={{
                  color: isFilmstrip ? "#F2BE7E" : "var(--accent-primary)",
                }}
              >
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{memory.location.label}</span>
                <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-75" />
              </a>
            ) : (
              <span className="flex min-w-0 items-center gap-1 truncate">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{memory.location.label}</span>
              </span>
            ))}
        </div>

        {memory.thoughts ? (
          <p
            title={memory.thoughts}
            className={`${isCompact ? "line-clamp-1" : "line-clamp-2"} break-words [overflow-wrap:anywhere] ${thoughtSizeClass}`}
            style={{ fontFamily: "var(--font-diary)" }}
          >
            {memory.thoughts}
          </p>
        ) : (
          <p
            className={`italic opacity-65 ${thoughtSizeClass}`}
            style={{ fontFamily: "var(--font-diary)" }}
          >
            A quiet moment kept...
          </p>
        )}
      </div>
    </motion.div>
  );
}
