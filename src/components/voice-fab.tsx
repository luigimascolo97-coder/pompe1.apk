// Pulsante microfono flottante: apre Diesel AI e inizia subito ad ascoltare (in basso a sinistra, i FAB stanno a destra).

import { useRouter } from "expo-router";
import { Pressable, StyleSheet } from "react-native";

import { MaterialCommunityIcons } from "@/src/components/ui";
import { useTheme } from "@/src/theme";

export function VoiceFab({ bottom }: { bottom: number }) {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <Pressable
      testID="voice-fab"
      accessibilityRole="button"
      accessibilityLabel="Parla con Diesel AI"
      onPress={() => router.navigate("/ai?voice=1")}
      style={({ pressed }) => [styles.fab, { bottom, backgroundColor: colors.surfaceTertiary, borderColor: colors.brandPrimary }, pressed && { opacity: 0.8 }]}
    >
      <MaterialCommunityIcons name="microphone" size={26} color={colors.brandPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    left: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
});
