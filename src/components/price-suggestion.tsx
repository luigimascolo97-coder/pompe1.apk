// Listino aggiornato: quando il costo sale propone il nuovo prezzo di vendita con lo stesso margine.

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { eur } from "@/src/lib/format";
import { Button, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export interface PriceSuggestion {
  part_id: string;
  name: string;
  old_purchase: number;
  new_purchase: number;
  sale_price: number;
  suggested_sale_price: number;
  margin_pct: number;
}

export function PriceSuggestionDialog({ items, onClose }: { items: PriceSuggestion[]; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [done, setDone] = useState<string[]>([]);

  const apply = useMutation({
    mutationFn: (s: PriceSuggestion) => api.patch(`/api/parts/${s.part_id}`, { sale_price: s.suggested_sale_price }),
    onSuccess: (_r, s) => {
      setDone((d) => [...d, s.part_id]);
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      queryClient.invalidateQueries({ queryKey: ["part", s.part_id] });
      toast.show(`${s.name}: prezzo di vendita ${eur(s.suggested_sale_price)}`);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const pending = items.filter((s) => !done.includes(s.part_id));
  const close = () => {
    setDone([]);
    onClose();
  };

  return (
    <Modal visible={items.length > 0} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="price-suggestion-dialog">
          <View style={styles.head}>
            <MaterialCommunityIcons name="trending-up" size={26} color={colors.warning} />
            <Text style={styles.title}>Costo aumentato</Text>
          </View>
          <Text style={styles.sub}>Aggiorna il prezzo di vendita per mantenere lo stesso margine.</Text>
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: spacing.sm }}>
            {items.map((s) => {
              const applied = done.includes(s.part_id);
              return (
                <View key={s.part_id} style={styles.row} testID={`price-suggestion-${s.part_id}`}>
                  <Text style={styles.name}>{s.name}</Text>
                  <Text style={styles.sub}>
                    Acquisto {eur(s.old_purchase)} → {eur(s.new_purchase)} · margine {String(s.margin_pct).replace(".", ",")}%
                  </Text>
                  <View style={styles.priceRow}>
                    <Text style={styles.sub}>Vendita {eur(s.sale_price)} →</Text>
                    <Text style={styles.newPrice}>{eur(s.suggested_sale_price)}</Text>
                  </View>
                  <Button
                    label={applied ? "Aggiornato" : "Aggiorna prezzo di vendita"}
                    icon={applied ? "check" : "tag-arrow-up-outline"}
                    size="sm"
                    variant={applied ? "secondary" : "primary"}
                    disabled={applied}
                    loading={apply.isPending && apply.variables?.part_id === s.part_id}
                    onPress={() => apply.mutate(s)}
                    testID={`price-suggestion-apply-${s.part_id}`}
                  />
                </View>
              );
            })}
          </ScrollView>
          <Button label={pending.length ? "Lascia i prezzi attuali" : "Chiudi"} variant="secondary" size="sm" onPress={close} testID="price-suggestion-close" />
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 440, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  row: { gap: 4, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  priceRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.xs },
  newPrice: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 22 },
}));
