"use client";

import { FormEvent, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { KeyRound, Loader2, Lock, Sparkles, User } from "lucide-react";

interface FirstTimeSetupModalProps {
  open: boolean;
  onCompleted: (username: string) => void;
}

/**
 * First-time credential setup modal shown immediately after the owner's first
 * Google OAuth login when no local username/password exists yet in MongoDB.
 */
export function FirstTimeSetupModal({
  open,
  onCompleted,
}: FirstTimeSetupModalProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Password and confirmation do not match.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/auth/setup-credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        username?: string;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error ?? "Could not save your username and password.");
        return;
      }

      onCompleted(data.username ?? username.trim().toLowerCase());
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6 backdrop-blur-sm"
        >
          <motion.section
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="first-time-setup-title"
            className="w-full max-w-sm rounded-3xl border p-6 shadow-2xl"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--border-warm)",
              color: "var(--ink-primary)",
            }}
          >
            <div className="mb-5 flex flex-col items-center text-center">
              <div
                className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl shadow-sm"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent-primary)",
                }}
              >
                <KeyRound className="h-5 w-5" />
              </div>
              <h2
                id="first-time-setup-title"
                className="font-serif text-2xl font-medium tracking-tight"
              >
                Set up your login
              </h2>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: "var(--ink-muted)" }}
              >
                Welcome! Choose a username and password so next time you can
                sign in with either Google or your own credentials.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <label className="block">
                <span
                  className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider"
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
                    required
                    minLength={3}
                    maxLength={32}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Choose a username"
                    className="w-full rounded-xl border py-2.5 pr-3.5 pl-10 text-sm outline-none transition"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
              </label>

              <label className="block">
                <span
                  className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider"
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
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full rounded-xl border py-2.5 pr-3.5 pl-10 text-sm outline-none transition"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
              </label>

              <label className="block">
                <span
                  className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Confirm Password
                </span>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                    style={{ color: "var(--ink-muted)" }}
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-xl border py-2.5 pr-3.5 pl-10 text-sm outline-none transition"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border-warm)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
              </label>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-600"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-sm transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "var(--accent-contrast)",
                }}
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving credentials...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Save &amp; Continue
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
