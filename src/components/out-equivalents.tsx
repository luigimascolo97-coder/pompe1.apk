// Prima di ordinare: pezzi finiti o sotto scorta che hanno un equivalente disponibile (gruppo collegato o stesso codice).
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { eur } from "@/src/lib/format";
import { getPrefs } from "@/src/lib/prefs";
import { availableEquivalents, listGroups } from "@/src/local/equiv";
import { db } from "@/src/local/store";
import { Card, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

export function OutWithEquivalents() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const q = useQuery({
    queryKey: ["out-equivalents"],
    queryFn: async () => {
      const d = await db();
      const parts = d.parts.filter((p) => !p.deleted_at);
      const groups = await listGroups();
      const min = getPrefs().minStock;
      const vanName = (id: string | null) => (id ? (d.vans.find((v) => v.id === id)?.name ?? "Furgone") : "Officina");
      const out = [];
      for (const p of parts.filter((x) => !x.vehicle_id && x.quantity <= (x.min_stock > 0 ? x.min_stock : min))) {
        const eq = await availableEquivalents(p, parts, groups);
        if (eq.length) out.push({ part: p, eq: eq.slice(0, 4).map((e) => ({ ...e, where: vanName(e.vehicle_id) })) });
      }
      return out;
    },
  });
  const rows = q.data ?? [];
  if (!rows.length) return null;
  return (
    <View style={{ gap: spacing.sm, marginBottom: spacing.md }} testID="out-equivalents">
      <View style={styles.head}>
        <MaterialCommunityIcons name="swap-horizontal-circle-outline" size={20} color={colors.success} />
        <Text style={styles.label}>Prima di ordinare: {rows.length} {rows.length === 1 ? "pezzo ha" : "pezzi hanno"} un equivalente disponibile</Text>
      </View>
      {rows.map(({ part, eq }) => (
        <Card key={part.id} style={{ gap: spacing.xs }} testID={`out-eq-${part.id}`}>
          <Pressable onPress={() => router.push(`/ricambio/${part.id}`)}>
            <Text style={styles.title} numberOfLines={1}>{part.name}</Text>
            <Text style={styles.sub}>{part.code ? `Cod. ${part.code} · ` : ""}{part.quantity <= 0 ? "ESAURITO" : `solo ${part.quantity} pz`}</Text>
          </Pressable>
          {eq.map((e) => (
            <Pressable key={e.id} onPress={() => router.push(`/ricambio/${e.id}`)} style={styles.eqRow} testID={`out-eq-alt-${e.id}`}>
              <MaterialCommunityIcons name="arrow-right" size={16} color={colors.success} />
              <Text style={[styles.sub, { flex: 1, color: colors.onSurface }]} numberOfLines={1}>
                {[e.name, e.supplier, e.code].filter(Boolean).join(" · ")}
              </Text>
              <Text style={[styles.sub, { color: colors.success, fontWeight: "700" }]}>{e.quantity} pz · {e.where}{e.sale_price ? ` · ${eur(e.sale_price)}` : ""}</Text>
            </Pressable>
          ))}
        </Card>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  label: { color: c.onSurface, fontSize: fontSizes.sm, fontWeight: "700", flex: 1 },
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  eqRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minHeight: 44 },
}));
