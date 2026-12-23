"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  BookHeart,
  Plus,
  LogOut,
  Loader2,
  Camera,
  HardDrive,
  Sun,
  Moon,
  Palette,
  Play,
  FileDown,
  Map as MapIcon,
} from "lucide-react";
import PolaroidCard from "@/components/PolaroidCard";
import { usePreferences } from "@/components/PreferencesProvider";
import type {
  Memory,
  PaginatedMemoriesResponse,
  StorageHealthResponse,
} from "@/types/memory";

// Dynamic bundle splitting: interactive modals are never downloaded on initial paint
const CaptureSheet = dynamic(
  () => import("@/components/CaptureSheet").then((m) => m.CaptureSheet),
  { ssr: false },
);

const PictureBookModal = dynamic(
  () => import("@/components/PictureBookModal").then((m) => m.PictureBookModal),
  { ssr: false },
);

const AppearanceDrawer = dynamic(
  () => import("@/components/AppearanceDrawer").then((m) => m.AppearanceDrawer),
  { ssr: false },
);

const FirstTimeSetupModal = dynamic(
  () =>
    import("@/components/FirstTimeSetupModal").then(
      (m) => m.FirstTimeSetupModal,
    ),
  { ssr: false },
);

const MemoryMapModal = dynamic(
  () => import("@/components/MemoryMapModal").then((m) => m.MemoryMapModal),
  { ssr: false },
);

const ExportPdfModal = dynamic(
  () => import("@/components/ExportPdfModal").then((m) => m.ExportPdfModal),
  { ssr: false },
);

const EditMemoryModal = dynamic(
  () => import("@/components/EditMemoryModal").then((m) => m.EditMemoryModal),
  { ssr: false },
);

/**
 * Keepsake Home — Warm Customizable Timeline Deck
 *
 * - Cursor-paginated infinite scroll (12 memories per page)
 * - Customizable warm theme palette, light/dark mode, card design, deck layout, and font
 * - Shared-element morph into full-screen Picture Book Mode
 * - Floating `+` button for <15-second on-the-go capture
 */
export default function TimelinePage() {
  const router = useRouter();
  const { preferences, toggleColorMode } = usePreferences();

  const [memories, setMemories] = useState<Memory[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [captureOpen, setCaptureOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapRefreshKey, setMapRefreshKey] = useState(0);
  // Set when the book was opened from the map; otherwise it shows the timeline.
  const [mapBook, setMapBook] = useState<Memory[] | null>(null);
  const [editingMemory, setEditingMemory] = useState<Memory | null>(null);
  const [bookAutoPlay, setBookAutoPlay] = useState(false);
  const [needsCredentialSetup, setNeedsCredentialSetup] = useState(false);
  const [activeBookIndex, setActiveBookIndex] = useState<number | null>(null);
  const [health, setHealth] = useState<StorageHealthResponse | null>(null);

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const fetchPage = useCallback(
    async (cursor: string | null, isInitial = false) => {
      if (isInitial) {
        setInitialLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams({ limit: "12" });
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/memories?${params.toString()}`);
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) {
          throw new Error("Could not load your diary right now.");
        }

        const data = (await res.json()) as PaginatedMemoriesResponse;
        setMemories((prev) => (isInitial ? data.items : [...prev, ...data.items]));
        setNextCursor(data.nextCursor);
        setHasMore(data.hasMore);
      } catch (err) {
        setError((err as Error).message || "Failed to load memories.");
      } finally {
        setInitialLoading(false);
        setLoadingMore(false);
      }
    },
    [router],
  );

  // Initial timeline + storage health + first-time credential setup check
  useEffect(() => {
    void fetchPage(null, true);
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StorageHealthResponse | null) => {
        if (data) setHealth(data);
      })
      .catch(() => {});
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { needsCredentialSetup?: boolean } | null) => {
        if (data?.needsCredentialSetup) {
          setNeedsCredentialSetup(true);
        }
      })
      .catch(() => {});
  }, [fetchPage]);

  // Cursor-based infinite scroll via IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loadingMore || initialLoading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && nextCursor) {
          void fetchPage(nextCursor, false);
        }
      },
      { rootMargin: "320px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, initialLoading, nextCursor, fetchPage]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  function handleCreated(memory: Memory) {
    setMemories((prev) => [memory, ...prev]);
  }

  function handleUpdated(updated: Memory) {
    setMemories((prev) =>
      prev.map((m) => (m.id === updated.id ? updated : m)),
    );
    setMapBook((prev) =>
      prev ? prev.map((m) => (m.id === updated.id ? updated : m)) : null,
    );
    setMapRefreshKey((key) => key + 1);
  }

  function handleDeleted(id: string) {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    const next = (mapBook ?? memories).filter((m) => m.id !== id);
    if (mapBook) {
      setMapBook(next.length > 0 ? next : null);
      setMapRefreshKey((key) => key + 1);
    }
    setActiveBookIndex((current) => {
      if (current === null || next.length === 0) return null;
      return Math.min(current, next.length - 1);
    });
  }

  function handleStartSlideshow() {
    if (memories.length < 2) return;
    setBookAutoPlay(true);
    setActiveBookIndex(0);
  }

  function handleCloseBook() {
    setActiveBookIndex(null);
    setBookAutoPlay(false);
    setMapBook(null);
  }

  const deckContainerClass =
    preferences.deckView === "masonry"
      ? "columns-1 gap-6 sm:columns-2 lg:columns-3"
      : preferences.deckView === "editorial"
        ? "mx-auto flex max-w-2xl flex-col gap-8"
        : preferences.deckView === "compact"
          ? "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
          : "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <div className="min-h-dvh pb-28">
      {/* Sticky Warm Glassmorphic Top Bar */}
      <header
        className="sticky top-0 z-30 border-b glass-surface"
        style={{ borderColor: "var(--border-warm)" }}
      >
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div
              className="hidden h-9 w-9 items-center justify-center rounded-xl shadow-sm sm:flex"
              style={{
                backgroundColor: "var(--accent-primary)",
                color: "var(--accent-contrast)",
              }}
            >
              <BookHeart className="h-4 w-4" />
            </div>
            <div>
              <h1 className="font-serif text-xl font-medium leading-none tracking-tight">
                Keepsake
              </h1>
              <p
                className="mt-0.5 hidden text-[11px] sm:block"
                style={{ color: "var(--ink-muted)" }}
              >
                Warm visual diary
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            {health && health.storage.warning && (
              <span
                title={`Free MongoDB bucket at ${health.storage.usedPercent}% capacity`}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-700"
              >
                <HardDrive className="h-3 w-3" />
                {health.storage.usedPercent}%
              </span>
            )}

            {/* Quick Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleColorMode}
              title={
                preferences.colorMode === "light"
                  ? "Switch to Candlelit Dark mode"
                  : "Switch to Warm Light mode"
              }
              aria-label="Toggle light and dark mode"
              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1.5 text-xs sm:px-3 font-medium transition hover:opacity-85"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-warm)",
                color: "var(--ink-primary)",
              }}
            >
              {preferences.colorMode === "light" ? (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-300" />
                  <span className="hidden sm:inline">Light</span>
                </>
              )}
            </button>

            {/* Slideshow Button */}
            <button
              type="button"
              onClick={handleStartSlideshow}
              disabled={memories.length < 2}
              title="Play a slideshow of your memories in Picture Book mode"
              aria-label="Play slideshow"
              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1.5 text-xs sm:px-3 font-medium transition hover:opacity-85 disabled:opacity-40"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-warm)",
                color: "var(--ink-primary)",
              }}
            >
              <Play className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Slideshow</span>
            </button>

            {/* Memory Map Button */}
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              title="See your memories on a map"
              aria-label="Open memory map"
              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1.5 text-xs sm:px-3 font-medium transition hover:opacity-85"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-warm)",
                color: "var(--ink-primary)",
              }}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Map</span>
            </button>

            {/* Picture Book PDF Export Button */}
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              title="Download a Picture Book PDF for a date range"
              aria-label="Download Picture Book PDF"
              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1.5 text-xs sm:px-3 font-medium transition hover:opacity-85"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-warm)",
                color: "var(--ink-primary)",
              }}
            >
              <FileDown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">PDF</span>
            </button>

            {/* Customize Style Button */}
            <button
              type="button"
              onClick={() => setAppearanceOpen(true)}
              title="Customize theme, cards, layout & font"
              aria-label="Customize diary appearance"
              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1.5 text-xs sm:px-3 font-medium transition hover:opacity-85"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--border-warm)",
                color: "var(--accent-primary)",
              }}
            >
              <Palette className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Style</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1.5 text-xs sm:px-3 font-medium transition hover:opacity-85"
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-warm)",
                color: "var(--ink-muted)",
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Timeline Deck */}
      <main className="mx-auto max-w-5xl px-4 pt-7 sm:px-6">
        {error && (
          <div className="mb-6 rounded-2xl border border-rose-300/60 bg-rose-500/10 px-4 py-3 text-sm text-rose-600">
            {error}
          </div>
        )}

        {initialLoading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="animate-pulse rounded-2xl border p-3 pb-5"
                style={{
                  backgroundColor: "var(--surface-card)",
                  borderColor: "var(--border-warm)",
                }}
              >
                <div
                  className="aspect-[4/5] w-full rounded-xl"
                  style={{ backgroundColor: "var(--surface-elevated)" }}
                />
                <div
                  className="mt-4 h-3 w-1/2 rounded"
                  style={{ backgroundColor: "var(--surface-elevated)" }}
                />
                <div
                  className="mt-2.5 h-4 w-5/6 rounded"
                  style={{ backgroundColor: "var(--surface-elevated)" }}
                />
              </div>
            ))}
          </div>
        ) : memories.length === 0 ? (
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="mx-auto mt-16 max-w-sm rounded-3xl border p-8 text-center shadow-polaroid"
            style={{
              backgroundColor: "var(--surface-card)",
              borderColor: "var(--border-warm)",
            }}
          >
            <div
              className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-primary)",
              }}
            >
              <Camera className="h-6 w-6" />
            </div>
            <h2 className="font-serif text-2xl font-medium">
              Your first page awaits
            </h2>
            <p
              className="mt-2 text-sm leading-relaxed"
              style={{ color: "var(--ink-muted)" }}
            >
              Snap a photo, jot down a thought, save the place on Google Maps,
              and attach a 30-second song clip.
            </p>
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              className="mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium shadow-sm transition hover:opacity-95"
              style={{
                backgroundColor: "var(--accent-primary)",
                color: "var(--accent-contrast)",
              }}
            >
              <Plus className="h-4 w-4" />
              Capture first memory
            </button>
          </motion.section>
        ) : (
          <>
            <div className={deckContainerClass}>
              {memories.map((memory, index) => (
                <PolaroidCard
                  key={memory.id}
                  memory={memory}
                  index={index}
                  cardDesign={preferences.cardDesign}
                  deckView={preferences.deckView}
                  fontStyle={preferences.fontStyle}
                  onSelect={() => setActiveBookIndex(index)}
                />
              ))}
            </div>

            {/* Infinite Scroll Sentinel */}
            <div
              ref={sentinelRef}
              className="flex items-center justify-center py-10"
            >
              {loadingMore && (
                <span
                  className="inline-flex items-center gap-2 text-xs font-medium"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading older memories...
                </span>
              )}
              {!hasMore && memories.length > 0 && (
                <span
                  className="font-serif text-xs italic"
                  style={{ color: "var(--ink-muted)" }}
                >
                  You&apos;ve reached the beginning of your diary.
                </span>
              )}
            </div>
          </>
        )}
      </main>

      <footer
        className="fixed inset-x-0 bottom-0 z-30 border-t glass-surface px-4 py-2 text-center sm:px-6"
        style={{ borderColor: "var(--border-warm)" }}
      >
        <p
          className="text-xs"
          style={{ color: "var(--ink-muted)" }}
        >
          Made with care by{" "}
          <span
            className="text-lg leading-none"
            style={{
              color: "var(--accent-primary)",
              fontFamily: "var(--font-hand)",
            }}
          >
            Ak
          </span>
        </p>
      </footer>

      {/* Floating Quick Capture `+` Button */}
      <motion.button
        type="button"
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => setCaptureOpen(true)}
        aria-label="Capture new memory"
        className="fixed bottom-14 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full shadow-xl transition hover:opacity-95 sm:bottom-16 sm:right-8"
        style={{
          backgroundColor: "var(--accent-primary)",
          color: "var(--accent-contrast)",
          boxShadow: "0 14px 32px -10px var(--accent-primary)",
        }}
      >
        <Plus className="h-6 w-6" />
      </motion.button>

      {/* Dynamically Loaded Modals & Drawers */}
      <CaptureSheet
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        onCreated={handleCreated}
      />

      <AppearanceDrawer
        open={appearanceOpen}
        onClose={() => setAppearanceOpen(false)}
      />

      <FirstTimeSetupModal
        open={needsCredentialSetup}
        onCompleted={() => setNeedsCredentialSetup(false)}
      />

      <ExportPdfModal open={exportOpen} onClose={() => setExportOpen(false)} />

      {mapOpen && (
        <MemoryMapModal
          onClose={() => setMapOpen(false)}
          onOpenBook={(items, index) => {
            setMapBook(items);
            setActiveBookIndex(index);
          }}
          bookOpen={activeBookIndex !== null}
          refreshKey={mapRefreshKey}
        />
      )}

      <PictureBookModal
        memories={mapBook ?? memories}
        activeIndex={activeBookIndex}
        autoPlayOnOpen={bookAutoPlay}
        onChangeIndex={(idx) => setActiveBookIndex(idx)}
        onClose={handleCloseBook}
        onDeleted={handleDeleted}
        onEdit={(memory) => setEditingMemory(memory)}
      />

      <EditMemoryModal
        memory={editingMemory}
        onClose={() => setEditingMemory(null)}
        onUpdated={handleUpdated}
      />
    </div>
  );
}
