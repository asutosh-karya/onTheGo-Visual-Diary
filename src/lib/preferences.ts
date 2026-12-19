/**
 * User appearance preferences for Keepsake.
 *
 * Keeps customization focused on a curated set of warm, cohesive options so
 * every combination looks intentional and editorial.
 */

export type ColorMode = "light" | "dark";

export type ThemeColorId =
  | "terracotta"
  | "honey"
  | "sage"
  | "rosewood"
  | "espresso";

export type CardDesignId = "polaroid" | "filmstrip" | "minimal" | "vintage";

export type DeckViewId = "grid" | "masonry" | "editorial" | "compact";

export type FontStyleId =
  | "handwritten"
  | "editorial"
  | "modern"
  | "typewriter";

export interface DiaryPreferences {
  colorMode: ColorMode;
  themeColor: ThemeColorId;
  cardDesign: CardDesignId;
  deckView: DeckViewId;
  fontStyle: FontStyleId;
}

export const DEFAULT_PREFERENCES: DiaryPreferences = {
  colorMode: "light",
  themeColor: "terracotta",
  cardDesign: "polaroid",
  deckView: "grid",
  fontStyle: "handwritten",
};

export interface ThemeColorOption {
  id: ThemeColorId;
  label: string;
  swatch: string;
  /** Light mode tokens */
  light: {
    bg: string;
    card: string;
    elevated: string;
    ink: string;
    muted: string;
    border: string;
    accent: string;
    accentSoft: string;
    accentContrast: string;
    glowA: string;
    glowB: string;
  };
  /** Candlelit warm dark mode tokens */
  dark: {
    bg: string;
    card: string;
    elevated: string;
    ink: string;
    muted: string;
    border: string;
    accent: string;
    accentSoft: string;
    accentContrast: string;
    glowA: string;
    glowB: string;
  };
}

export const THEME_COLOR_OPTIONS: readonly ThemeColorOption[] = [
  {
    id: "terracotta",
    label: "Terracotta",
    swatch: "#C66B49",
    light: {
      bg: "#FBF5EE",
      card: "#FFFDF9",
      elevated: "#F5EAE0",
      ink: "#261B15",
      muted: "#7D685C",
      border: "#E8D9CA",
      accent: "#C66B49",
      accentSoft: "#F7E3D8",
      accentContrast: "#FFFDF9",
      glowA: "rgba(217, 134, 96, 0.20)",
      glowB: "rgba(241, 189, 138, 0.18)",
    },
    dark: {
      bg: "#18120F",
      card: "#231B16",
      elevated: "#2E231D",
      ink: "#F6ECE3",
      muted: "#B6A194",
      border: "#3B2D25",
      accent: "#DF8462",
      accentSoft: "#3B261E",
      accentContrast: "#18120F",
      glowA: "rgba(223, 132, 98, 0.16)",
      glowB: "rgba(181, 118, 70, 0.14)",
    },
  },
  {
    id: "honey",
    label: "Golden Honey",
    swatch: "#C58B2A",
    light: {
      bg: "#FCF8EE",
      card: "#FFFDF8",
      elevated: "#F5ECD8",
      ink: "#261F14",
      muted: "#7B6E57",
      border: "#EAE0C8",
      accent: "#B87D1E",
      accentSoft: "#F7EAC8",
      accentContrast: "#FFFDF8",
      glowA: "rgba(229, 179, 77, 0.22)",
      glowB: "rgba(235, 198, 128, 0.18)",
    },
    dark: {
      bg: "#17140E",
      card: "#231E15",
      elevated: "#2E271B",
      ink: "#F7F0E2",
      muted: "#B7AA92",
      border: "#3C3323",
      accent: "#E3AE4B",
      accentSoft: "#392F1A",
      accentContrast: "#17140E",
      glowA: "rgba(227, 174, 75, 0.15)",
      glowB: "rgba(191, 137, 52, 0.13)",
    },
  },
  {
    id: "sage",
    label: "Warm Sage",
    swatch: "#5F7A61",
    light: {
      bg: "#F6F7F1",
      card: "#FDFDF9",
      elevated: "#EBF0E4",
      ink: "#1E241E",
      muted: "#657063",
      border: "#DCE3D5",
      accent: "#557157",
      accentSoft: "#E0EBDD",
      accentContrast: "#FDFDF9",
      glowA: "rgba(128, 160, 124, 0.18)",
      glowB: "rgba(209, 194, 151, 0.18)",
    },
    dark: {
      bg: "#131713",
      card: "#1D231D",
      elevated: "#262E26",
      ink: "#EDF2EA",
      muted: "#9FAEA0",
      border: "#303B30",
      accent: "#88AE89",
      accentSoft: "#243225",
      accentContrast: "#131713",
      glowA: "rgba(136, 174, 137, 0.14)",
      glowB: "rgba(173, 158, 114, 0.12)",
    },
  },
  {
    id: "rosewood",
    label: "Rosewood",
    swatch: "#A95B6A",
    light: {
      bg: "#FBF4F3",
      card: "#FFFDFC",
      elevated: "#F4E5E5",
      ink: "#281A1D",
      muted: "#7D6469",
      border: "#E8D5D7",
      accent: "#A65363",
      accentSoft: "#F5DCE1",
      accentContrast: "#FFFDFC",
      glowA: "rgba(205, 124, 139, 0.20)",
      glowB: "rgba(232, 179, 154, 0.18)",
    },
    dark: {
      bg: "#181113",
      card: "#24191C",
      elevated: "#302125",
      ink: "#F7ECEE",
      muted: "#B89DA2",
      border: "#3D2B30",
      accent: "#DC8294",
      accentSoft: "#3B2228",
      accentContrast: "#181113",
      glowA: "rgba(220, 130, 148, 0.15)",
      glowB: "rgba(181, 116, 102, 0.13)",
    },
  },
  {
    id: "espresso",
    label: "Espresso",
    swatch: "#5C4334",
    light: {
      bg: "#F8F3EC",
      card: "#FFFDF9",
      elevated: "#EFE6DA",
      ink: "#221A15",
      muted: "#736358",
      border: "#E2D6C7",
      accent: "#5C4334",
      accentSoft: "#EADFD3",
      accentContrast: "#FFFDF9",
      glowA: "rgba(153, 116, 87, 0.18)",
      glowB: "rgba(214, 182, 143, 0.18)",
    },
    dark: {
      bg: "#14110F",
      card: "#1F1A16",
      elevated: "#2A231E",
      ink: "#F3EBE2",
      muted: "#AC9D90",
      border: "#362D27",
      accent: "#C8A482",
      accentSoft: "#312720",
      accentContrast: "#14110F",
      glowA: "rgba(200, 164, 130, 0.14)",
      glowB: "rgba(148, 106, 75, 0.13)",
    },
  },
];

export const CARD_DESIGN_OPTIONS: readonly {
  id: CardDesignId;
  label: string;
  description: string;
}[] = [
  {
    id: "polaroid",
    label: "Polaroid",
    description: "Classic warm frame with subtle tilt",
  },
  {
    id: "vintage",
    label: "Scrapbook",
    description: "Parchment border & taped journal feel",
  },
  {
    id: "filmstrip",
    label: "35mm Film",
    description: "Analog dark border & sprocket frame",
  },
  {
    id: "minimal",
    label: "Gallery",
    description: "Clean edge-to-edge modern card",
  },
];

export const DECK_VIEW_OPTIONS: readonly {
  id: DeckViewId;
  label: string;
  description: string;
}[] = [
  {
    id: "grid",
    label: "Deck Grid",
    description: "Balanced 3-column Polaroid deck",
  },
  {
    id: "masonry",
    label: "Scrapbook",
    description: "Organic flowing masonry columns",
  },
  {
    id: "editorial",
    label: "Journal",
    description: "Focused single-column story feed",
  },
  {
    id: "compact",
    label: "Contact Sheet",
    description: "Dense 4-column visual overview",
  },
];

export const FONT_STYLE_OPTIONS: readonly {
  id: FontStyleId;
  label: string;
  sample: string;
  cssVar: string;
}[] = [
  {
    id: "handwritten",
    label: "Handwritten",
    sample: "Warm ink & margin notes",
    cssVar: "var(--font-hand)",
  },
  {
    id: "editorial",
    label: "Editorial Serif",
    sample: "Timeless printed book",
    cssVar: "var(--font-serif)",
  },
  {
    id: "modern",
    label: "Clean Sans",
    sample: "Crisp everyday clarity",
    cssVar: "var(--font-sans)",
  },
  {
    id: "typewriter",
    label: "Typewriter",
    sample: "Field notes & timestamps",
    cssVar: "var(--font-mono)",
  },
];

export const PREFERENCES_STORAGE_KEY = "keepsake_preferences_v1";

export function getThemeOption(id: ThemeColorId): ThemeColorOption {
  return (
    THEME_COLOR_OPTIONS.find((opt) => opt.id === id) ?? THEME_COLOR_OPTIONS[0]
  );
}

export function getFontCssVar(id: FontStyleId): string {
  return (
    FONT_STYLE_OPTIONS.find((opt) => opt.id === id)?.cssVar ?? "var(--font-hand)"
  );
}
