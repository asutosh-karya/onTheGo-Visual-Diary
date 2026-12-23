"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, FileDown, Loader2, X } from "lucide-react";
import { downloadPictureBookPdf } from "@/lib/exportDiary";
import type { Memory, PaginatedMemoriesResponse } from "@/types/memory";

interface ExportPdfModalProps {
  open: boolean;
  onClose: () => void;
}

/** Hard cap so a single PDF (and its in-browser image fetches) stays sane. */
const MAX_EXPORT_MEMORIES = 100;

/** Formats a Date as a local `YYYY-MM-DD` value for `<input type="date">`. */
function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Fetches every memory in the [from, to] capturedAt range by walking the
 * cursor pagination of `GET /api/memories`. Returns more than the cap once
 * the limit is exceeded so the caller can ask for a narrower range.
 */
async function fetchMemoriesInRange(
  from: string,
  to: string,
): Promise<Memory[]> {
  const collected: Memory[] = [];
  let cursor: string | null = null;

  for (;;) {
    const params = new URLSearchParams({ limit: "24" });
    // Send local day boundaries; a bare date would be read as a UTC day.
    if (from) params.set("from", new Date(`${from}T00:00:00`).toISOString());
    if (to) params.set("to", new Date(`${to}T23:59:59.999`).toISOString());
    if (cursor) params.set("cursor", cursor);

    const res = await fetch(`/api/memories?${params.toString()}`);
    if (res.status === 401) {
      throw new Error("Your session expired. Please sign in again.");
    }
    if (!res.ok) {
      throw new Error("Could not load memories for that date range.");
    }

    const data = (await res.json()) as PaginatedMemoriesResponse;
    collected.push(...data.items);

    if (collected.length > MAX_EXPORT_MEMORIES) return collected;
    if (!data.hasMore || !data.nextCursor) return collected;
    cursor = data.nextCursor;
  }
}

/**
 * Picture Book PDF export dialog.
 *
 * Lets the owner pick a `from`/`to` date range (with quick presets), then
 * downloads a chronological Picture Book PDF — cover page plus one spread
 * per memory — for exactly that range.
 */
export function ExportPdfModal({ open, onClose }: ExportPdfModalProps) {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Default to the current month whenever the dialog is opened fresh.
  useEffect(() => {
    if (!open) return;
    const now = new Date();
    setFromDate(
      toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1)),
    );
    setToDate(toDateInputValue(now));
    setError(null);
    setSuccess(null);
    setProgress(null);
  }, [open]);

  function applyPreset(preset: "month" | "year" | "all") {
    const now = new Date();
    setError(null);
    setSuccess(null);
    if (preset === "month") {
      setFromDate(toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1)));
      setToDate(toDateInputValue(now));
    } else if (preset === "year") {
      setFromDate(toDateInputValue(new Date(now.getFullYear(), 0, 1)));
      setToDate(toDateInputValue(now));
    } else {
      setFromDate("");
      setToDate(toDateInputValue(now));
    }
  }

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    // Edge cases: inverted range.
    if (fromDate && toDate && fromDate > toDate) {
      setError("The From date must be on or before the To date.");
      return;
    }

    setBusy(true);
    setProgress(null);
    try {
      const memories = await fetchMemoriesInRange(fromDate, toDate);

      if (memories.length === 0) {
        setError(
          fromDate || toDate
            ? "No memories found in that date range. Try widening the dates."
            : "Your diary has no memories yet to export.",
        );
        return;
      }

      if (memories.length > MAX_EXPORT_MEMORIES) {
        setError(
          `That range holds more than ${MAX_EXPORT_MEMORIES} memories, so the PDF would be very large. Please narrow the dates and try again.`,
        );
        return;
      }

      const result = await downloadPictureBookPdf(memories, (done, total) => {
        setProgress({ done, total });
      });

      setSuccess(
        `Picture Book PDF downloaded — ${memories.length} ${
          memories.length === 1 ? "memory" : "memories"
        }, ${result.pages} pages.` +
          (result.missingPhotos > 0
            ? ` ${result.missingPhotos} photo${result.missingPhotos === 1 ? "" : "s"} could not be loaded and show as a colour page.`
            : ""),
      );
    } catch (err) {
      setError(
        (err as Error).message || "Could not generate the Picture Book PDF.",
      );
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const inputStyle = {
    backgroundColor: "var(--surface-card)",
    borderColor: "var(--border-warm)",
    color: "var(--ink-primary)",
  } as const;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => {
            if (!busy) onClose();
          }}
        >
          <motion.section
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 300 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-pdf-title"
            className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--border-warm)",
              color: "var(--ink-primary)",
            }}
          >
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: "var(--border-warm)" }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-primary)",
                  }}
                >
                  <BookOpen className="h-4 w-4" />
                </span>
                <div>
                  <h2
                    id="export-pdf-title"
                    className="font-serif text-lg font-medium leading-tight"
                  >
                    Picture Book PDF
                  </h2>
                  <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                    Download memories between two dates as a book
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                aria-label="Close PDF export"
                className="rounded-full p-1.5 transition hover:opacity-80 disabled:opacity-40"
                style={{ color: "var(--ink-muted)" }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleGenerate}
              className="space-y-4 overflow-y-auto px-5 py-5"
            >
              {/* Quick presets */}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["month", "This month"],
                    ["year", "This year"],
                    ["all", "All time"],
                ] as const
                ).map(([preset, label]) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={busy}
                    onClick={() => applyPreset(preset)}
                    className="rounded-full border px-3 py-1.5 text-xs font-medium transition hover:opacity-85 disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span
                    className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    From
                  </span>
                  <input
                    type="date"
                    value={fromDate}
                    disabled={busy}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none transition disabled:opacity-50"
                    style={inputStyle}
                  />
                </label>
                <label className="block">
                  <span
                    className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    To
                  </span>
                  <input
                    type="date"
                    value={toDate}
                    disabled={busy}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none transition disabled:opacity-50"
                    style={inputStyle}
                  />
                </label>
              </div>

              <p className="text-[11px] leading-relaxed" style={{ color: "var(--ink-muted)" }}>
                Leave From empty for everything up to To. Up to{" "}
                {MAX_EXPORT_MEMORIES} memories per book — narrow the range for
                larger spans.
              </p>

              {progress && (
                <div>
                  <div
                    className="h-2 overflow-hidden rounded-full"
                    style={{ backgroundColor: "var(--surface-elevated)" }}
                    role="progressbar"
                    aria-valuenow={progress.done}
                    aria-valuemin={0}
                    aria-valuemax={progress.total}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.round((progress.done / progress.total) * 100)}%`,
                        backgroundColor: "var(--accent-primary)",
                      }}
                    />
                  </div>
                  <p
                    className="mt-1.5 text-[11px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Building page {progress.done} of {progress.total}…
                  </p>
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-600"
                >
                  {error}
                </p>
              )}

              {success && (
                <p
                  role="status"
                  className="rounded-xl bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-700"
                >
                  {success}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-sm transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "var(--accent-contrast)",
                }}
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {progress
                      ? `Building PDF… ${progress.done}/${progress.total}`
                      : "Finding memories…"}
                  </>
                ) : (
                  <>
                    <FileDown className="h-4 w-4" />
                    Download Picture Book PDF
                  </>
                )}
              </button>
            </form>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
