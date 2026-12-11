// Articoli equivalenti già in giacenza: condividono almeno un codice (principale o alternativo) con il ricambio.

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { linkedParts } from "@/src/local/equiv";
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
  // gruppo "Collega equivalenti" (marche/codici diversi)
  const linkQ = useQuery({ queryKey: ["equiv-linked", part.id, part.code], queryFn: () => linkedParts(part) });
  const linked = linkQ.data?.parts ?? [];
  const vanName = (id: string | null) => (id ? (linkQ.data?.vans?.find((v) => v.id === id)?.name ?? "Furgone") : "Officina");
  const list = (q.data ?? []).filter((e) => !linked.some((l) => l.id === e.id));
  const available = list.filter((e) => e.quantity > 0).length;
  const hasCodes = !!part.code || (part.alt_codes ?? []).length > 0;

  return (
    <View style={styles.section} testID="equivalents-section">
      <View style={styles.head}>
        <Text style={[styles.label, { flex: 1 }]}>Equivalenti in magazzino</Text>
        <Pressable onPress={() => router.push(`/equivalenti?part=${part.id}`)} style={styles.linkBtn} testID="equivalents-link-button" accessibilityRole="button">
          <MaterialCommunityIcons name="link-variant-plus" size={18} color={colors.brandPrimary} />
          <Text style={[styles.title, { color: colors.brandPrimary, fontSize: fontSizes.sm }]}>Collega equivalenti</Text>
        </Pressable>
      </View>
      {linked.length ? (
        <Card style={{ gap: 0 }} testID="equivalents-linked">
          <Text style={styles.sub}>{linkQ.data?.group?.name ? `Gruppo: ${linkQ.data.group.name}` : "Collegati"}</Text>
          {linked.map((e) => (
            <Pressable key={e.id} style={styles.row} onPress={() => router.push(`/ricambio/${e.id}`)} testID={`equivalent-linked-${e.id}`}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.title} numberOfLines={2}>{e.name}</Text>
                <Text style={styles.sub} numberOfLines={1}>{[e.supplier, e.code && `Cod. ${e.code}`].filter(Boolean).join(" · ")}</Text>
                <View style={styles.meta}>
                  <MaterialCommunityIcons name={e.vehicle_id ? "truck-outline" : "warehouse"} size={14} color={colors.muted} />
                  <Text style={styles.sub}>{vanName(e.vehicle_id)}{e.vehicle_id ? (e.sale_price ? ` · ${eur(e.sale_price)} +iva` : "") : e.purchase_price ? ` · ${eur(e.purchase_price_vat || e.purchase_price * 1.22)} ci` : ""}</Text>
                </View>
              </View>
              <Badge label={e.quantity > 0 ? `${e.quantity} pz` : "Esaurito"} tone={e.quantity > 0 ? "success" : "neutral"} />
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
            </Pressable>
          ))}
        </Card>
      ) : null}
      {!hasCodes ? (
        <Text style={styles.sub}>Aggiungi il codice principale o altri codici per trovare i pezzi equivalenti.</Text>
      ) : q.isLoading ? (
        <Text style={styles.sub}>Cerco gli equivalenti…</Text>
      ) : list.length === 0 ? (
        linked.length ? null : <Text style={styles.sub} testID="equivalents-empty">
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
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: spacing.xs },
}));
