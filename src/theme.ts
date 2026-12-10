// Design tokens: DieselTech Pro — dark-first utility theme (officina, alta leggibilità).
// Keys match the "color" block of /app/design_guidelines.json.

import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from "react-native";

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

export const defaultScheme = "dark" satisfies ColorScheme;

export const themes: { light?: ThemeColors; dark: ThemeColors } = { dark, light };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

// tema scelto in Impostazioni: Scuro, Chiaro o Automatico (segue il telefono)
export function useTheme(): { scheme: ColorScheme; colors: ThemeColors; scale: number } {
  const system = useColorScheme();
  const { theme, uiSize } = usePrefs();
  const scheme: ColorScheme = theme === "system" ? (system === "light" ? "light" : "dark") : theme;
  return { scheme, colors: themes[scheme] ?? themes.dark, scale: uiSize === "large" ? 1.15 : 1 };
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
