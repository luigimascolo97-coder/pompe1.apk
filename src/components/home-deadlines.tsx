// Home: bollo, revisione e assicurazione in scadenza questo mese (o già scaduti) per ogni veicolo, furgoni e auto personali.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import type { Vehicle } from "@/src/lib/types";
import { Badge, Card, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

const KINDS = [["bollo_expiry", "Bollo"], ["revisione_expiry", "Revisione"], ["insurance_expiry", "Assicurazione"]] as const;
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function HomeDeadlines() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const q = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const now = new Date();
  const today = localDay(now);
  const monthEnd = localDay(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const rows = (q.data ?? [])
    .flatMap((v) => KINDS.map(([k, label]) => ({ v, label, due: String(v[k] ?? "").slice(0, 10) })))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.due) && r.due <= monthEnd)
    .sort((a, b) => a.due.localeCompare(b.due));
  if (!rows.length) return null;
  return (
    <Card style={{ gap: spacing.xs }} testID="home-deadlines">
      <View style={styles.head}>
        <MaterialCommunityIcons name="calendar-alert" size={22} color={colors.warning} />
        <Text style={styles.title}>Scadenze veicoli di questo mese</Text>
      </View>
      {rows.map((r) => {
        const late = r.due < today;
        return (
          <Pressable key={`${r.v.id}-${r.label}`} onPress={() => router.push(`/veicolo/${r.v.id}`)} style={styles.row} testID={`home-deadline-${r.v.id}-${r.label}`}>
            <MaterialCommunityIcons name={r.v.vehicle_type === "personale" ? "car" : "van-utility"} size={20} color={colors.onSurfaceSecondary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{r.label} · {r.v.name}</Text>
              <Text style={styles.sub}>{r.due.split("-").reverse().join("/")}{r.v.plate ? ` · ${r.v.plate}` : ""}</Text>
            </View>
            <Badge label={late ? "Scaduta" : r.due === today ? "Oggi" : "Questo mese"} tone={late ? "error" : "warning"} />
          </Pressable>
        );
      })}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700", flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48 },
  name: { color: c.onSurface, fontSize: fontSizes.sm, fontWeight: "600" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
}));
