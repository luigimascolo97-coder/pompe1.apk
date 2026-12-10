// Schermata di sblocco con PIN a 6 cifre (funziona anche senza rete).

import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useAuth } from "@/src/lib/auth";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];

export function PinUnlock() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { user, offline, unlock } = useAuth();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const press = async (k: string) => {
    if (busy) return;
    if (k === "del") return setPin((p) => p.slice(0, -1));
    if (!k) return;
    const next = (pin + k).slice(0, 6);
    setPin(next);
    setError(null);
    if (next.length === 6) {
      setBusy(true);
      const res = await unlock(next);
      setBusy(false);
      if (!res.ok) {
        setError(res.message);
        setPin("");
      }
    }
  };

  return (
    <Screen testID="pin-unlock-screen">
      <View style={[styles.wrap, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }]}>
        <MaterialCommunityIcons name="lock-outline" size={44} color={colors.brandPrimary} />
        <Text style={styles.title}>Inserisci il PIN</Text>
        <Text style={styles.sub}>{user?.name || user?.email}</Text>
        {offline ? (
          <View style={[styles.badge, { backgroundColor: colors.surfaceTertiary }]} testID="pin-offline-badge">
            <MaterialCommunityIcons name="wifi-off" size={14} color={colors.muted} />
            <Text style={styles.badgeText}>Senza rete: uso i dati salvati sul telefono</Text>
          </View>
        ) : null}
        <View style={styles.dots} testID="pin-dots">
          {Array.from({ length: 6 }).map((_, i) => (
            <View key={i} style={[styles.dot, { borderColor: colors.brandPrimary }, i < pin.length && { backgroundColor: colors.brandPrimary }]} />
          ))}
        </View>
        <Text style={[styles.error, { color: colors.error }]} testID="pin-error">
          {error ?? " "}
        </Text>
        <View style={styles.pad}>
          {KEYS.map((k, i) => (
            <Pressable
              key={i}
              disabled={!k}
              onPress={() => press(k)}
              testID={k ? `pin-key-${k}` : undefined}
              accessibilityLabel={k === "del" ? "Cancella" : k}
              style={({ pressed }) => [styles.key, k && { backgroundColor: colors.surfaceTertiary }, pressed && { opacity: 0.6 }]}
            >
              {k === "del" ? <MaterialCommunityIcons name="backspace-outline" size={24} color={colors.onSurface} /> : <Text style={styles.keyText}>{k}</Text>}
            </Pressable>
          ))}
        </View>
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { flex: 1, alignItems: "center", paddingHorizontal: spacing.lg, gap: spacing.sm },
  title: { fontFamily: fonts.displayBold, fontSize: fontSizes.xxl, color: c.onSurface, marginTop: spacing.sm },
  sub: { fontSize: fontSizes.base, color: c.muted },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.lg },
  badgeText: { fontSize: fontSizes.sm, color: c.muted },
  dots: { flexDirection: "row", gap: 14, marginTop: spacing.lg },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  error: { fontSize: fontSizes.sm, minHeight: 20 },
  pad: { flexDirection: "row", flexWrap: "wrap", width: 288, justifyContent: "space-between", rowGap: 16, marginTop: spacing.md },
  key: { width: 80, height: 64, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  keyText: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface },
}));
