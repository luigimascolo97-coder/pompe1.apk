// Articoli equivalenti già in giacenza: condividono almeno un codice (principale o alternativo) con il ricambio.

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { eur } from "@/src/lib/format";
import type { Part } from "@/src/lib/types";
import { Badge, Card, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

interface Equivalent {
  id: string;
  name: string;
  code: string;
  quantity: number;
  sale_price: number;
  location: string;
  vehicle_id: string | null;
  warehouse: string;
  matched: { code: string; label: string }[];
}

export function EquivalentsSection({ part }: { part: Part }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const q = useQuery({ queryKey: ["equivalents", part.id], queryFn: () => api.get<Equivalent[]>(`/api/parts/${part.id}/equivalents`) });
  const list = q.data ?? [];
  const available = list.filter((e) => e.quantity > 0).length;
  const hasCodes = !!part.code || (part.alt_codes ?? []).length > 0;

  return (
    <View style={styles.section} testID="equivalents-section">
      <Text style={styles.label}>Equivalenti in magazzino</Text>
      {!hasCodes ? (
        <Text style={styles.sub}>Aggiungi il codice principale o altri codici per trovare i pezzi equivalenti.</Text>
      ) : q.isLoading ? (
        <Text style={styles.sub}>Cerco gli equivalenti…</Text>
      ) : list.length === 0 ? (
        <Text style={styles.sub} testID="equivalents-empty">
          Nessun altro articolo con gli stessi codici.
        </Text>
      ) : (
        <>
          {part.quantity <= 0 && available > 0 ? (
            <Card testID="equivalents-alert" style={{ borderColor: colors.success }}>
              <Text style={[styles.title, { color: colors.success }]}>
                Esaurito, ma hai {available} {available === 1 ? "equivalente disponibile" : "equivalenti disponibili"}
              </Text>
            </Card>
          ) : null}
          <Card style={{ gap: 0 }}>
            {list.map((e) => (
              <Pressable key={e.id} style={styles.row} onPress={() => router.push(`/ricambio/${e.id}`)} testID={`equivalent-${e.id}`}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.title} numberOfLines={2}>
                    {e.name}
                  </Text>
                  <Text style={styles.sub} numberOfLines={2}>
                    {e.matched.map((m) => `${m.code}${m.label ? ` (${m.label})` : ""}`).join(" · ")}
                  </Text>
                  <View style={styles.meta}>
                    <MaterialCommunityIcons name={e.vehicle_id ? "truck-outline" : "warehouse"} size={14} color={colors.muted} />
                    <Text style={styles.sub}>
                      {e.warehouse}
                      {e.location ? ` · ${e.location}` : ""}
                      {e.sale_price ? ` · ${eur(e.sale_price)}` : ""}
                    </Text>
                  </View>
                </View>
                <Badge label={e.quantity > 0 ? `${e.quantity} pz` : "Esaurito"} tone={e.quantity > 0 ? "success" : "neutral"} testID={`equivalent-qty-${e.id}`} />
                <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
              </Pressable>
            ))}
          </Card>
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  section: { gap: spacing.sm },
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  title: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  meta: { flexDirection: "row", alignItems: "center", gap: 4 },
}));
