"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  getFontCssVar,
  getThemeOption,
  type CardDesignId,
  type ColorMode,
  type DeckViewId,
  type DiaryPreferences,
  type FontStyleId,
  type ThemeColorId,
} from "@/lib/preferences";

interface PreferencesContextValue {
  preferences: DiaryPreferences;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
  setThemeColor: (themeColor: ThemeColorId) => void;
  setCardDesign: (cardDesign: CardDesignId) => void;
  setDeckView: (deckView: DeckViewId) => void;
  setFontStyle: (fontStyle: FontStyleId) => void;
  resetPreferences: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

/**
 * Applies the selected warm palette, light/dark mode, and diary font variables
 * to the document root so every surface transitions smoothly.
 */
function applyPreferencesToDom(prefs: DiaryPreferences): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const theme = getThemeOption(prefs.themeColor);
  const tokens = prefs.colorMode === "dark" ? theme.dark : theme.light;

  root.dataset.mode = prefs.colorMode;
  root.dataset.theme = prefs.themeColor;

  root.style.setProperty("--surface-bg", tokens.bg);
  root.style.setProperty("--surface-card", tokens.card);
  root.style.setProperty("--surface-elevated", tokens.elevated);
  root.style.setProperty("--ink-primary", tokens.ink);
  root.style.setProperty("--ink-muted", tokens.muted);
  root.style.setProperty("--border-warm", tokens.border);
  root.style.setProperty("--accent-primary", tokens.accent);
  root.style.setProperty("--accent-soft", tokens.accentSoft);
  root.style.setProperty("--accent-contrast", tokens.accentContrast);
  root.style.setProperty("--glow-a", tokens.glowA);
  root.style.setProperty("--glow-b", tokens.glowB);
  root.style.setProperty("--font-diary", getFontCssVar(prefs.fontStyle));
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] =
    useState<DiaryPreferences>(DEFAULT_PREFERENCES);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate saved preferences from localStorage once on mount.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DiaryPreferences>;
        setPreferences((prev) => ({
          colorMode: parsed.colorMode === "dark" ? "dark" : prev.colorMode,
          themeColor: parsed.themeColor ?? prev.themeColor,
          cardDesign: parsed.cardDesign ?? prev.cardDesign,
          deckView: parsed.deckView ?? prev.deckView,
          fontStyle: parsed.fontStyle ?? prev.fontStyle,
        }));
      }
    } catch {
      // Fall back to default warm light theme if storage is unavailable.
    } finally {
      setHydrated(true);
    }
  }, []);

  // Sync CSS tokens and persist to localStorage whenever preferences change.
  useEffect(() => {
    applyPreferencesToDom(preferences);
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        PREFERENCES_STORAGE_KEY,
        JSON.stringify(preferences),
      );
    } catch {
      // Ignore quota / private mode errors.
    }
  }, [preferences, hydrated]);

  const setColorMode = useCallback((colorMode: ColorMode) => {
    setPreferences((prev) => ({ ...prev, colorMode }));
  }, []);

  const toggleColorMode = useCallback(() => {
    setPreferences((prev) => ({
      ...prev,
      colorMode: prev.colorMode === "light" ? "dark" : "light",
    }));
  }, []);

  const setThemeColor = useCallback((themeColor: ThemeColorId) => {
    setPreferences((prev) => ({ ...prev, themeColor }));
  }, []);

  const setCardDesign = useCallback((cardDesign: CardDesignId) => {
    setPreferences((prev) => ({ ...prev, cardDesign }));
  }, []);

  const setDeckView = useCallback((deckView: DeckViewId) => {
    setPreferences((prev) => ({ ...prev, deckView }));
  }, []);

  const setFontStyle = useCallback((fontStyle: FontStyleId) => {
    setPreferences((prev) => ({ ...prev, fontStyle }));
  }, []);

  const resetPreferences = useCallback(() => {
    setPreferences(DEFAULT_PREFERENCES);
  }, []);

  const value = useMemo(
    () => ({
      preferences,
      setColorMode,
      toggleColorMode,
      setThemeColor,
      setCardDesign,
      setDeckView,
      setFontStyle,
      resetPreferences,
    }),
    [
      preferences,
      setColorMode,
      toggleColorMode,
      setThemeColor,
      setCardDesign,
      setDeckView,
      setFontStyle,
      resetPreferences,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error("usePreferences must be used inside PreferencesProvider");
  }
  return ctx;
}
