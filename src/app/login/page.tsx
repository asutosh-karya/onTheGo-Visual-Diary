"use client";

import { FormEvent, Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { BookOpen, Lock, Moon, Sparkles, Sun, User } from "lucide-react";
import { usePreferences } from "@/components/PreferencesProvider";

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  unauthorized_email:
    "Access denied. This Google account is not allowed to open this diary.",
  google_not_configured:
    "Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local.",
  oauth_cancelled: "Google sign-in was cancelled.",
  invalid_state: "Sign-in session expired. Please try again.",
  oauth_failed: "Google sign-in failed. Please try again.",
};

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { preferences, toggleColorMode } = usePreferences();

  const oauthErrorCode = searchParams.get("error");
  const oauthErrorMessage = oauthErrorCode
    ? OAUTH_ERROR_MESSAGES[oauthErrorCode] ?? "Unable to sign in with Google."
    : null;

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Sign in failed. Please check your credentials.");
        setSubmitting(false);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  const displayedError = error ?? oauthErrorMessage;

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      {/* Light / Dark Mode Quick Toggle */}
      <button
        type="button"
        onClick={toggleColorMode}
        aria-label={
          preferences.colorMode === "light"
            ? "Switch to dark mode"
            : "Switch to light mode"
        }
        className="fixed right-5 top-5 z-20 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm transition hover:opacity-85"
        style={{
          backgroundColor: "var(--surface-card)",
          borderColor: "var(--border-warm)",
          color: "var(--ink-primary)",
        }}
      >
        {preferences.colorMode === "light" ? (
          <>
            <Moon className="h-3.5 w-3.5" />
            <span>Dark</span>
          </>
        ) : (
          <>
            <Sun className="h-3.5 w-3.5" />
            <span>Light</span>
          </>
        )}
      </button>

      {/* Ambient warm backdrop blobs */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full blur-3xl animate-ambient-float"
        style={{ backgroundColor: "var(--glow-a)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full blur-3xl animate-ambient-float"
        style={{ backgroundColor: "var(--glow-b)" }}
      />

      <motion.section
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-sm rounded-3xl border p-7 shadow-[0_24px_60px_-20px_rgba(38,27,21,0.22)] backdrop-blur-xl"
        style={{
          backgroundColor:
            "color-mix(in srgb, var(--surface-card) 85%, transparent)",
          borderColor: "var(--border-warm)",
        }}
      >
        <div className="mb-6 flex flex-col items-center text-center">
          <div
            className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl shadow-md"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "var(--accent-contrast)",
            }}
          >
            <BookOpen className="h-6 w-6" />
          </div>
          <h1
            className="text-3xl font-semibold tracking-tight"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Keepsake
          </h1>
          <p className="mt-1 text-sm" style={{ color: "var(--ink-muted)" }}>
            Your warm, private visual diary
          </p>
        </div>

        {/* Primary Google Sign-In Button */}
        <a
          href="/api/auth/google"
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-sm transition hover:opacity-95 active:scale-[0.99]"
          style={{
            backgroundColor: "var(--surface-card)",
            borderColor: "var(--border-warm)",
            color: "var(--ink-primary)",
          }}
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="h-4 w-4 shrink-0"
          >
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.69-3.77H1.37v3.09A12 12 0 0 0 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.37 14.32a7.21 7.21 0 0 1 0-4.64V6.59H1.37a12 12 0 0 0 0 10.82l4-3.09Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.37 6.59l4 3.09A7.15 7.15 0 0 1 12 4.75Z"
            />
          </svg>
          <span>Continue with Google</span>
        </a>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3">
          <span
            className="h-px flex-1"
            style={{ backgroundColor: "var(--border-warm)" }}
          />
          <span
            className="text-[11px] font-medium uppercase tracking-wider"
            style={{ color: "var(--ink-muted)" }}
          >
            or local login
          </span>
          <span
            className="h-px flex-1"
            style={{ backgroundColor: "var(--border-warm)" }}
          />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider"
              style={{ color: "var(--ink-muted)" }}
            >
              Username
            </span>
            <div className="relative">
              <User
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--ink-muted)" }}
              />
              <input
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full rounded-xl border py-2.5 pr-3.5 pl-10 text-sm outline-none transition"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  borderColor: "var(--border-warm)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>
          </label>

          <label className="block">
            <span
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider"
              style={{ color: "var(--ink-muted)" }}
            >
              Password
            </span>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--ink-muted)" }}
              />
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-xl border py-2.5 pr-3.5 pl-10 text-sm outline-none transition"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  borderColor: "var(--border-warm)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>
          </label>

          {displayedError && (
            <p
              role="alert"
              className="rounded-xl bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-600"
            >
              {displayedError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-sm transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "var(--accent-contrast)",
            }}
          >
            <Sparkles className="h-4 w-4" />
            {submitting ? "Opening diary..." : "Open My Diary"}
          </button>
        </form>
      </motion.section>
    </main>
  );
}

/**
 * Warm, glassmorphic login screen for Keepsake with Google OAuth (restricted to
 * the `ALLOWED_GOOGLE_EMAIL` account) and local credential fallback.
 */
export default function LoginPage() {
  return (
    <Suspense fallback={<main className="min-h-dvh" />}>
      <LoginFormContent />
    </Suspense>
  );
}
