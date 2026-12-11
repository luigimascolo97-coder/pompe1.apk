// Riepilogo subito dopo il carico di una fattura/scansione in Officina: tasto "→ Furgone" su ogni articolo caricato.
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import type { Part, Vehicle } from "@/src/lib/types";
import { TransferSheet } from "@/src/components/transfer-sheet";
import { Button } from "@/src/components/ui";
import { makeStyles, radius, spacing, fontSizes, useTheme } from "@/src/theme";

export function LoadedToVan({ items, onClose }: { items: { id: string; name: string; quantity: number }[] | null; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [moving, setMoving] = useState<Part | null>(null);
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles"), enabled: !!items });
  const open = async (id: string) => setMoving(await api.get<Part>(`/api/parts/${id}`));
  return (
    <Modal visible={!!items} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="loaded-to-van">
          <Text style={styles.title}>Caricato in Officina</Text>
          <Text style={styles.sub}>Vuoi portare subito qualcosa sul furgone?</Text>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: spacing.sm }}>
            {(items ?? []).map((it) => (
              <View key={it.id} style={styles.row}>
                <Text style={[styles.name, { flex: 1 }]} numberOfLines={2}>{it.name} · +{it.quantity} pz</Text>
                {vehiclesQ.data?.length ? <Button label="→ Furgone" size="sm" variant="secondary" onPress={() => void open(it.id)} testID={`loaded-tovan-${it.id}`} /> : null}
              </View>
            ))}
          </ScrollView>
          <Button label="Fatto" icon="check" onPress={onClose} testID="loaded-done" />
        </View>
      </View>
      <TransferSheet part={moving} onClose={() => setMoving(null)} />
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  panel: { width: "100%", maxWidth: 460, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { color: c.onSurface, fontSize: fontSizes.base },
}));
