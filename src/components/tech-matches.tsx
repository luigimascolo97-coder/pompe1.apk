// Nel lavoro: mentre scrivi il codice pompa mostra subito le tarature storiche (slide) che corrispondono.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";

import { listTech, searchTech } from "@/src/local/techdocs";
import { Card, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function TechMatches({ code }: { code: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const [c, setC] = useState(code.trim());
  useEffect(() => {
    const t = setTimeout(() => setC(code.trim()), 250);
    return () => clearTimeout(t);
  }, [code]);
  const q = useQuery({ queryKey: ["techdocs"], queryFn: listTech });
  const hits = useMemo(() => {
    if (norm(c).length < 3) return [];
    // stessa ricerca della scheda Storiche, così "Vedi" mostra esattamente queste
    return searchTech((q.data ?? []).filter((d) => d.kind === "storica"), c).sort((a, b) => Number(b.pump_code === norm(c)) - Number(a.pump_code === norm(c)));
  }, [q.data, c]);
  if (!hits.length) return null;
  const open = () => router.push(`/tarature?tab=storiche&q=${encodeURIComponent(c)}`);
  return (
    <View style={styles.box} testID="tech-matches">
      <View style={styles.head}>
        <MaterialCommunityIcons name="history" size={18} color={colors.brandPrimary} />
        <Text style={styles.label}>Tarature storiche trovate: {hits.length}</Text>
      </View>
      {hits.slice(0, 4).map((d) => (
        <Card key={d.id} onPress={open} style={styles.card} testID={`tech-match-${d.id}`}>
          <Text style={styles.title} numberOfLines={1}>{d.title || d.pump_code}</Text>
          <Text style={styles.sub} numberOfLines={1}>{[d.pump_code, d.brand, d.year].filter(Boolean).join(" · ")}</Text>
          {d.values ? <Text style={styles.values} numberOfLines={3}>{d.values}</Text> : null}
        </Card>
      ))}
      {hits.length > 4 ? <Text style={styles.more} onPress={open} testID="tech-matches-all">Vedi tutte ({hits.length}) ›</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: { gap: spacing.sm, marginTop: -spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  label: { color: colors.brandPrimary, fontSize: fontSizes.sm, fontWeight: "700" },
  card: { gap: 2, padding: spacing.md },
  title: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  values: { color: colors.onSurfaceSecondary, fontSize: fontSizes.sm, marginTop: 2 },
  more: { color: colors.brandPrimary, fontSize: fontSizes.sm, fontWeight: "600", minHeight: 44, textAlignVertical: "center", paddingVertical: spacing.md },
}));
