"use client";

import { FormEvent, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Archive,
  Check,
  Download,
  KeyRound,
  LayoutGrid,
  Loader2,
  Moon,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
  Type,
  X,
} from "lucide-react";
import {
  CARD_DESIGN_OPTIONS,
  DECK_VIEW_OPTIONS,
  FONT_STYLE_OPTIONS,
  THEME_COLOR_OPTIONS,
} from "@/lib/preferences";
import { usePreferences } from "@/components/PreferencesProvider";

interface AppearanceDrawerProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Curated diary customization drawer.
 *
 * Lets the user switch between Warm Light / Candlelit Dark mode and choose
 * from a focused set of warm color palettes, card designs, deck layouts, and
 * journal font styles with instant live preview.
 */
export function AppearanceDrawer({ open, onClose }: AppearanceDrawerProps) {
  const {
    preferences,
    setColorMode,
    setThemeColor,
    setCardDesign,
    setDeckView,
    setFontStyle,
    resetPreferences,
  } = usePreferences();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);

  const [exportingZip, setExportingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [zipSuccess, setZipSuccess] = useState<string | null>(null);

  async function handleExportZip() {
    if (exportingZip) return;
    setExportingZip(true);
    setZipError(null);
    setZipSuccess(null);

    try {
      const res = await fetch("/api/export/zip");
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not export diary backup.");
      }

      const blob = await res.blob();
      const today = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `keepsake-backup-${today}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setZipSuccess("Backup downloaded.");
    } catch (err) {
      setZipError(
        err instanceof Error ? err.message : "Failed to export backup.",
      );
    } finally {
      setExportingZip(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPwdError(null);
    setPwdSuccess(null);

    if (newPassword !== confirmPassword) {
      setPwdError("New password and confirmation do not match.");
      return;
    }

    setPwdSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPwdError(data.error ?? "Could not update password.");
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwdSuccess("Password updated and encrypted in database.");
    } catch {
      setPwdError("Network error. Please try again.");
    } finally {
      setPwdSaving(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-end bg-black/45 backdrop-blur-sm sm:items-stretch"
        >
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 310 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t shadow-2xl sm:max-h-none sm:w-full sm:max-w-md sm:rounded-none sm:rounded-l-3xl sm:border-l sm:border-t-0"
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
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-primary)",
                  }}
                >
                  <Palette className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-serif text-lg font-medium leading-tight">
                    Diary Settings
                  </h2>
                  <p
                    className="text-xs"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Theme, cards, layout, font &amp; security
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close style settings"
                className="rounded-full p-1.5 transition hover:opacity-80"
                style={{ color: "var(--ink-muted)" }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
              {/* Light / Dark Mode */}
              <section>
                <span
                  className="mb-2.5 block text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Lighting Mode
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setColorMode("light")}
                    className="flex items-center justify-center gap-2 rounded-2xl border px-3.5 py-2.5 text-sm font-medium transition"
                    style={{
                      backgroundColor:
                        preferences.colorMode === "light"
                          ? "var(--accent-soft)"
                          : "var(--surface-card)",
                      borderColor:
                        preferences.colorMode === "light"
                          ? "var(--accent-primary)"
                          : "var(--border-warm)",
                      color:
                        preferences.colorMode === "light"
                          ? "var(--accent-primary)"
                          : "var(--ink-primary)",
                    }}
                  >
                    <Sun className="h-4 w-4" />
                    Warm Light
                  </button>
                  <button
                    type="button"
                    onClick={() => setColorMode("dark")}
                    className="flex items-center justify-center gap-2 rounded-2xl border px-3.5 py-2.5 text-sm font-medium transition"
                    style={{
                      backgroundColor:
                        preferences.colorMode === "dark"
                          ? "var(--accent-soft)"
                          : "var(--surface-card)",
                      borderColor:
                        preferences.colorMode === "dark"
                          ? "var(--accent-primary)"
                          : "var(--border-warm)",
                      color:
                        preferences.colorMode === "dark"
                          ? "var(--accent-primary)"
                          : "var(--ink-primary)",
                    }}
                  >
                    <Moon className="h-4 w-4" />
                    Candlelit Dark
                  </button>
                </div>
              </section>

              {/* Warm Theme Color Palette */}
              <section>
                <span
                  className="mb-2.5 block text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Warm Theme Color
                </span>
                <div className="grid grid-cols-5 gap-2">
                  {THEME_COLOR_OPTIONS.map((option) => {
                    const active = preferences.themeColor === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setThemeColor(option.id)}
                        className="flex flex-col items-center gap-1.5 rounded-2xl border p-2 transition"
                        style={{
                          backgroundColor: active
                            ? "var(--accent-soft)"
                            : "var(--surface-card)",
                          borderColor: active
                            ? "var(--accent-primary)"
                            : "var(--border-warm)",
                        }}
                      >
                        <span
                          className="flex h-7 w-7 items-center justify-center rounded-full shadow-inner ring-2 ring-white/50"
                          style={{ backgroundColor: option.swatch }}
                        >
                          {active && <Check className="h-3.5 w-3.5 text-white" />}
                        </span>
                        <span className="truncate text-[10px] font-medium">
                          {option.label.split(" ")[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Card Design */}
              <section>
                <span
                  className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Card Design
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {CARD_DESIGN_OPTIONS.map((option) => {
                    const active = preferences.cardDesign === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setCardDesign(option.id)}
                        className="rounded-2xl border p-3 text-left transition"
                        style={{
                          backgroundColor: active
                            ? "var(--accent-soft)"
                            : "var(--surface-card)",
                          borderColor: active
                            ? "var(--accent-primary)"
                            : "var(--border-warm)",
                        }}
                      >
                        <p className="text-sm font-medium">{option.label}</p>
                        <p
                          className="mt-0.5 text-[11px] leading-snug"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Deck View Layout */}
              <section>
                <span
                  className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Deck View
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {DECK_VIEW_OPTIONS.map((option) => {
                    const active = preferences.deckView === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setDeckView(option.id)}
                        className="rounded-2xl border p-3 text-left transition"
                        style={{
                          backgroundColor: active
                            ? "var(--accent-soft)"
                            : "var(--surface-card)",
                          borderColor: active
                            ? "var(--accent-primary)"
                            : "var(--border-warm)",
                        }}
                      >
                        <p className="text-sm font-medium">{option.label}</p>
                        <p
                          className="mt-0.5 text-[11px] leading-snug"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Font Style */}
              <section>
                <span
                  className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <Type className="h-3.5 w-3.5" />
                  Journal Font Style
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {FONT_STYLE_OPTIONS.map((option) => {
                    const active = preferences.fontStyle === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setFontStyle(option.id)}
                        className="rounded-2xl border p-3 text-left transition"
                        style={{
                          backgroundColor: active
                            ? "var(--accent-soft)"
                            : "var(--surface-card)",
                          borderColor: active
                            ? "var(--accent-primary)"
                            : "var(--border-warm)",
                        }}
                      >
                        <p className="text-xs font-semibold">{option.label}</p>
                        <p
                          className="mt-1 truncate text-base"
                          style={{
                            fontFamily: option.cssVar,
                            color: "var(--ink-muted)",
                          }}
                        >
                          {option.sample}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Account Security — Change Password */}
              <section
                className="border-t pt-5"
                style={{ borderColor: "var(--border-warm)" }}
              >
                <span
                  className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Change Password
                </span>

                <form onSubmit={handleChangePassword} className="space-y-2.5">
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="w-full rounded-xl border px-3.5 py-2 text-xs outline-none transition"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                      color: "var(--ink-primary)",
                    }}
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 8 characters)"
                    className="w-full rounded-xl border px-3.5 py-2 text-xs outline-none transition"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                      color: "var(--ink-primary)",
                    }}
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full rounded-xl border px-3.5 py-2 text-xs outline-none transition"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                      color: "var(--ink-primary)",
                    }}
                  />

                  {pwdError && (
                    <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-600">
                      {pwdError}
                    </p>
                  )}

                  {pwdSuccess && (
                    <p className="rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-700">
                      {pwdSuccess}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={pwdSaving}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium shadow-sm transition hover:opacity-95 disabled:opacity-60"
                    style={{
                      backgroundColor: "var(--accent-primary)",
                      color: "var(--accent-contrast)",
                    }}
                  >
                    {pwdSaving ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Updating...
                      </>
                    ) : (
                      "Update Password"
                    )}
                  </button>
                </form>
              </section>

              {/* Full Data Backup — Export as ZIP */}
              <section
                className="border-t pt-5"
                style={{ borderColor: "var(--border-warm)" }}
              >
                <span
                  className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <Archive className="h-3.5 w-3.5" />
                  Export Diary Data
                </span>
                <p
                  className="mb-3 text-xs leading-relaxed"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Download all your memories (JSON metadata and full-resolution
                  photos) in a single ZIP archive.
                </p>

                {zipError && (
                  <p className="mb-2.5 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-600">
                    {zipError}
                  </p>
                )}

                {zipSuccess && (
                  <p className="mb-2.5 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-700">
                    {zipSuccess}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => void handleExportZip()}
                  disabled={exportingZip}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-sm transition hover:opacity-90 disabled:opacity-60"
                  style={{
                    backgroundColor: "var(--surface-card)",
                    borderColor: "var(--border-warm)",
                    color: "var(--ink-primary)",
                  }}
                >
                  {exportingZip ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Preparing ZIP...
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      Export All Data (.zip)
                    </>
                  )}
                </button>
              </section>
            </div>

            {/* Footer */}
            <div
              className="flex items-center justify-between border-t px-5 py-3.5"
              style={{ borderColor: "var(--border-warm)" }}
            >
              <button
                type="button"
                onClick={resetPreferences}
                className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-80"
                style={{ color: "var(--ink-muted)" }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to defaults
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full px-4 py-1.5 text-xs font-medium shadow-sm transition hover:opacity-90"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "var(--accent-contrast)",
                }}
              >
                Done
              </button>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
