// Design tokens: DieselTech Pro — dark-first utility theme (officina, alta leggibilità).
// Keys match the "color" block of /app/design_guidelines.json.

import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from "react-native";

import { useLab } from "@/src/lib/lab";
import { usePrefs } from "@/src/lib/prefs";

export type ColorScheme = "light" | "dark";

const dark = {
  // Surfaces
  surface: "#0F1115",
  onSurface: "#F3F4F6",
  surfaceSecondary: "#1A1D24",
  onSurfaceSecondary: "#F3F4F6",
  surfaceTertiary: "#262B35",
  onSurfaceTertiary: "#FFFFFF",
  surfaceInverse: "#FFFFFF",
  onSurfaceInverse: "#0F1115",
  muted: "#9CA3AF",

  // Brand (amber workshop)
  brand: "#D97706",
  onBrand: "#0F1115",
  brandPrimary: "#F59E0B",
  onBrandPrimary: "#0F1115",
  brandSecondary: "#B45309",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#372A1A",
  onBrandTertiary: "#FDE68A",

  // Status
  success: "#10B981",
  onSuccess: "#0F1115",
  warning: "#F59E0B",
  onWarning: "#0F1115",
  error: "#EF4444",
  onError: "#FFFFFF",
  info: "#3B82F6",
  onInfo: "#FFFFFF",

  // Lines
  border: "#2D3748",
  borderStrong: "#4A5568",
  divider: "#1F2937",
};

export type ThemeColors = typeof dark;

// chiaro ad alto contrasto: leggibile al sole in campo
const light: ThemeColors = {
  surface: "#F4F5F7",
  onSurface: "#0F1115",
  surfaceSecondary: "#FFFFFF",
  onSurfaceSecondary: "#111827",
  surfaceTertiary: "#E5E7EB",
  onSurfaceTertiary: "#0F1115",
  surfaceInverse: "#0F1115",
  onSurfaceInverse: "#FFFFFF",
  muted: "#4B5563",
  brand: "#B45309",
  onBrand: "#FFFFFF",
  brandPrimary: "#C2410C",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#92400E",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#FDE7C7",
  onBrandTertiary: "#7C2D12",
  success: "#047857",
  onSuccess: "#FFFFFF",
  warning: "#B45309",
  onWarning: "#FFFFFF",
  error: "#B91C1C",
  onError: "#FFFFFF",
  info: "#1D4ED8",
  onInfo: "#FFFFFF",
  border: "#D1D5DB",
  borderStrong: "#9CA3AF",
  divider: "#E5E7EB",
};

// Tecnico / Moderno: blu notte con accento ciano (strumentazione)
const tecnico: ThemeColors = {
  surface: "#0B1014", onSurface: "#E6F1F5", surfaceSecondary: "#121A20", onSurfaceSecondary: "#E6F1F5",
  surfaceTertiary: "#1B262E", onSurfaceTertiary: "#FFFFFF", surfaceInverse: "#E6F1F5", onSurfaceInverse: "#0B1014", muted: "#8FA3AE",
  brand: "#00B8D4", onBrand: "#001A1F", brandPrimary: "#00E5FF", onBrandPrimary: "#001A1F", brandSecondary: "#0097A7", onBrandSecondary: "#FFFFFF",
  brandTertiary: "#0E3540", onBrandTertiary: "#A5F3FC", success: "#22C55E", onSuccess: "#03140A", warning: "#FBBF24", onWarning: "#1A1200",
  error: "#F87171", onError: "#1A0505", info: "#60A5FA", onInfo: "#06101F", border: "#22313B", borderStrong: "#3B4E5A", divider: "#16222A",
};

// Alto contrasto: nero puro, bianco puro, giallo
const contrasto: ThemeColors = {
  surface: "#000000", onSurface: "#FFFFFF", surfaceSecondary: "#000000", onSurfaceSecondary: "#FFFFFF",
  surfaceTertiary: "#1A1A1A", onSurfaceTertiary: "#FFFFFF", surfaceInverse: "#FFFFFF", onSurfaceInverse: "#000000", muted: "#E5E5E5",
  brand: "#FFFF00", onBrand: "#000000", brandPrimary: "#FFFF00", onBrandPrimary: "#000000", brandSecondary: "#FFD600", onBrandSecondary: "#000000",
  brandTertiary: "#333300", onBrandTertiary: "#FFFF00", success: "#00FF66", onSuccess: "#000000", warning: "#FFD600", onWarning: "#000000",
  error: "#FF3B3B", onError: "#000000", info: "#66CCFF", onInfo: "#000000", border: "#FFFFFF", borderStrong: "#FFFFFF", divider: "#FFFFFF",
};

export const defaultScheme = "dark" satisfies ColorScheme;

export const themes: { light?: ThemeColors; dark: ThemeColors; tecnico: ThemeColors; contrasto: ThemeColors } = { dark, light, tecnico, contrasto };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

// tema scelto in Impostazioni: Scuro, Chiaro, Tecnico, Alto contrasto o Automatico (segue il telefono)
const LAB_THEMES: Record<string, Partial<ThemeColors>> = {
  carbonio: { surface: "#0B0B0C", surfaceSecondary: "#161618", surfaceTertiary: "#222226", border: "#33312C", divider: "#1E1D1B", brandPrimary: "#FFB300" },
  oled: { surface: "#000000", surfaceSecondary: "#0A0A0A", surfaceTertiary: "#161616", border: "#262626", divider: "#141414" },
  verde: { surface: "#07120C", surfaceSecondary: "#0E1E15", surfaceTertiary: "#173022", border: "#1F4A33", divider: "#12261B", brandPrimary: "#22C55E" },
  blu: { surface: "#0A1020", surfaceSecondary: "#111A30", surfaceTertiary: "#1B2745", border: "#2A3A63", divider: "#16203A", brandPrimary: "#60A5FA" },
};

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors; scale: number } {
  const system = useColorScheme();
  const { theme, uiSize } = usePrefs();
  const scheme: ColorScheme = theme === "system" ? (system === "light" ? "light" : "dark") : theme === "light" ? "light" : "dark";
  const l = useLab();
  const lt = String(l.theme);
  const accent = String(l.accent || "");
  // temi e accento del Lab sopra ai temi classici
  const colors = useMemo(() => {
    const base = lt === "giorno" ? light : lt === "contrasto" ? contrasto : LAB_THEMES[lt] ? ({ ...dark, ...LAB_THEMES[lt] } as ThemeColors) : theme === "tecnico" ? tecnico : theme === "contrasto" ? contrasto : (themes[scheme] ?? dark);
    return accent ? ({ ...base, brandPrimary: accent, onBrandPrimary: accent === "#EF4444" ? "#FFFFFF" : "#111111" } as ThemeColors) : base;
  }, [lt, accent, theme, scheme]);
  const ts = Number(l.textScale) || 100;
  return { scheme: lt === "giorno" ? "light" : LAB_THEMES[lt] || lt === "contrasto" ? "dark" : scheme, colors, scale: (uiSize === "large" ? 1.15 : 1) * (ts / 100) };
}

// Peso grafico: Leggero (niente ombre/animazioni), Bilanciato, Ricco (ombre morbide, micro-animazioni)
export interface Look {
  weight: "leggero" | "bilanciato" | "ricco";
  motion: boolean; // animazioni attive
  cardRadius: number;
  shadow: ViewStyle;
  pressed: ViewStyle; // stile alla pressione
  duration: number; // ms per le transizioni
}
export function useLook(): Look {
  const base = useBaseLook();
  const l = useLab();
  const { colors } = useTheme();
  const r = Number(l.radius);
  const b = String(l.border);
  // raggio e contorni scelti nel Lab (i contorni viaggiano con l'ombra, applicata a schede e riquadri)
  return useMemo(() => {
    const edge: ViewStyle = b === "nessuno" ? { borderWidth: 0 } : b === "marcato" ? { borderWidth: 2 } : b === "neon" ? { borderWidth: 1.5, borderColor: colors.brandPrimary, shadowColor: colors.brandPrimary, shadowOpacity: 0.5, shadowRadius: 8 } : {};
    return { ...base, cardRadius: r >= 0 ? r : base.cardRadius, shadow: { ...base.shadow, ...edge } };
  }, [base, r, b, colors.brandPrimary]);
}
function useBaseLook(): Look {
  const { weight, animations } = usePrefs();
  const motion = animations && weight !== "leggero";
  if (weight === "leggero") return { weight, motion, cardRadius: radius.sm, shadow: {}, pressed: { opacity: 0.7 }, duration: 0 };
  if (weight === "ricco")
    return {
      weight, motion, cardRadius: radius.lg,
      shadow: { shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
      pressed: motion ? { opacity: 0.92, transform: [{ scale: 0.97 }] } : { opacity: 0.8 },
      duration: motion ? 260 : 0,
    };
  return { weight, motion, cardRadius: radius.md, shadow: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 1 }, pressed: motion ? { opacity: 0.85, transform: [{ scale: 0.985 }] } : { opacity: 0.8 }, duration: motion ? 160 : 0 };
}

// "Grande (tablet/furgone)": testi e altezze dei controlli più grandi
const SCALED = ["fontSize", "lineHeight", "minHeight", "height"] as const;
function scaleStyles<T extends Record<string, any>>(styles: T, k: number): T {
  if (k === 1) return styles;
  const out: Record<string, any> = {};
  for (const [name, st] of Object.entries(styles)) {
    const c = { ...st };
    for (const f of SCALED) if (typeof c[f] === "number" && (f.startsWith("font") || f === "lineHeight" || c[f] <= 72)) c[f] = Math.round(c[f] * k);
    out[name] = c;
  }
  return out as T;
}

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function makeStyles<T extends NamedStyles<T> | NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors, scale } = useTheme();
    return useMemo(() => StyleSheet.create(scaleStyles(factory(colors), scale)), [colors, scale]);
  };
}

// ---------------------------------------------------------------------------
// Non-color tokens (from design_guidelines.json)
// ---------------------------------------------------------------------------

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { sm: 6, md: 12, lg: 20, pill: 999 } as const;

export const fontSizes = { sm: 12, base: 14, lg: 16, xl: 20, xxl: 24 } as const;

// Barlow Condensed loaded via expo-font in app/_layout.tsx (4 weights).
export const fonts = {
  display: "BarlowCondensed",
  displayMedium: "BarlowCondensed-Medium",
  displaySemi: "BarlowCondensed-SemiBold",
  displayBold: "BarlowCondensed-Bold",
} as const;
