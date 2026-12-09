// Ricarica furgone: propone i pezzi sotto scorta del mezzo fino al doppio della scorta minima, prelevandoli dall'officina.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Modal, ScrollView, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { Button, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export interface RefillRow {
  part_id: string;
  name: string;
  code: string;
  quantity: number;
  min_stock: number;
  target: number;
  need: number;
  workshop_available: number;
  proposed: number;
}

export function useRefill(vehicleId: string | null) {
  return useQuery({
    queryKey: ["parts", "refill", vehicleId],
    queryFn: () => api.get<RefillRow[]>(`/api/vans/${vehicleId}/refill`),
    enabled: !!vehicleId,
  });
}

export function RefillSheet({ vehicleId, visible, onClose }: { vehicleId: string; visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const q = useRefill(vehicleId);
  const rows = q.data ?? [];
  const movable = rows.filter((r) => r.proposed > 0);

  const run = useMutation({
    mutationFn: () =>
      api.post<{ moved: { name: string; quantity: number }[]; errors: string[] }>(`/api/vans/${vehicleId}/refill`, {
        items: movable.map((r) => ({ part_id: r.part_id, quantity: r.proposed })),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries();
      const pz = res.moved.reduce((a, m) => a + m.quantity, 0);
      toast.show(res.errors.length ? `Caricati ${pz} pz · ${res.errors[0]}` : `Furgone ricaricato: ${pz} pz dall'officina`, res.errors.length ? "error" : undefined);
      onClose();
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="refill-sheet">
          <Text style={styles.title}>Ricarica furgone</Text>
          <Text style={styles.sub}>Porta i pezzi sotto scorta al doppio della scorta minima, prendendoli dall&apos;officina.</Text>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: spacing.sm }}>
            {rows.length === 0 ? (
              <Text style={styles.sub} testID="refill-empty">
                Nessun pezzo sotto scorta sul furgone 👍
              </Text>
            ) : (
              rows.map((r) => (
                <View key={r.part_id} style={styles.row} testID={`refill-row-${r.part_id}`}>
                  <MaterialCommunityIcons name={r.proposed > 0 ? "arrow-right-bold-circle" : "alert-circle-outline"} size={22} color={r.proposed > 0 ? colors.brandPrimary : colors.error} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{r.name}</Text>
                    <Text style={styles.sub}>
                      Furgone {r.quantity} → {r.quantity + r.proposed} (obiettivo {r.target}) · officina {r.workshop_available}
                    </Text>
                    {r.proposed < r.need ? <Text style={styles.warn}>{r.workshop_available <= 0 ? "Non disponibile in officina" : `In officina ne mancano ${Math.round((r.need - r.proposed) * 100) / 100}`}</Text> : null}
                  </View>
                  <Text style={styles.qty}>+{r.proposed}</Text>
                </View>
              ))
            )}
          </ScrollView>
          <View style={styles.actions}>
            <Button label="Chiudi" variant="secondary" size="sm" onPress={onClose} testID="refill-cancel-button" style={{ flex: 1 }} />
            <Button label={`Ricarica (${movable.length})`} icon="van-utility" size="sm" onPress={() => run.mutate()} loading={run.isPending} disabled={movable.length === 0} testID="refill-confirm-button" style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 460, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  warn: { color: colors.warning, fontSize: fontSizes.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  qty: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 22 },
  actions: { flexDirection: "row", gap: spacing.md },
}));
