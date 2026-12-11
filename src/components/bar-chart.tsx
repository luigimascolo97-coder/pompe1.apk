// Grafici a barre leggeri (solo View, nessuna libreria): orizzontali per categorie e verticali per i mesi.
import { Text, View } from "react-native";

import { makeStyles, radius, spacing, fontSizes, useLook, useTheme } from "@/src/theme";

const eur = (n: number) => `${Math.round(n).toLocaleString("it-IT")} €`;

export function HBars({ rows, testID }: { rows: { label: string; value: number; color?: string; note?: string }[]; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <View style={{ gap: spacing.sm }} testID={testID}>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: 2 }}>
          <View style={styles.between}>
            <Text style={styles.label} numberOfLines={1}>{r.label}</Text>
            <Text style={styles.value}>{eur(r.value)}{r.note ? ` · ${r.note}` : ""}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(2, (Math.abs(r.value) / max) * 100)}%`, backgroundColor: r.color ?? colors.brandPrimary }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

// colonne affiancate per mese (es. entrate vs uscite) + riga del margine
export function MonthBars({ months, testID }: { months: { label: string; a: number; b: number }[]; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const look = useLook();
  const max = Math.max(1, ...months.flatMap((m) => [m.a, m.b]));
  return (
    <View testID={testID}>
      <View style={styles.cols}>
        {months.map((m) => (
          <View key={m.label} style={styles.col}>
            <View style={styles.pair}>
              <View style={[styles.bar, { height: `${(m.a / max) * 100}%`, backgroundColor: colors.success, borderRadius: look.weight === "leggero" ? 0 : 3 }]} />
              <View style={[styles.bar, { height: `${(m.b / max) * 100}%`, backgroundColor: colors.error, borderRadius: look.weight === "leggero" ? 0 : 3 }]} />
            </View>
            <Text style={[styles.mLabel, { color: m.a - m.b >= 0 ? colors.success : colors.error }]}>{m.a - m.b >= 0 ? "▲" : "▼"}</Text>
            <Text style={styles.mLabel}>{m.label}</Text>
          </View>
        ))}
      </View>
      <View style={styles.legend}>
        <View style={[styles.dot, { backgroundColor: colors.success }]} />
        <Text style={styles.label}>Entrate</Text>
        <View style={[styles.dot, { backgroundColor: colors.error }]} />
        <Text style={styles.label}>Uscite</Text>
        <Text style={styles.label}>▲▼ margine del mese</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  between: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  label: { color: c.onSurface, fontSize: fontSizes.sm, flexShrink: 1 },
  value: { color: c.muted, fontSize: fontSizes.sm, fontWeight: "700", fontVariant: ["tabular-nums"] },
  track: { height: 10, borderRadius: radius.sm, backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.sm },
  cols: { flexDirection: "row", alignItems: "flex-end", height: 150, gap: 4 },
  col: { flex: 1, alignItems: "center", height: "100%", justifyContent: "flex-end" },
  pair: { flex: 1, width: "100%", flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 2 },
  bar: { width: "40%", minHeight: 1 },
  mLabel: { color: c.muted, fontSize: 11 },
  legend: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm, flexWrap: "wrap" },
  dot: { width: 10, height: 10, borderRadius: 5 },
}));
