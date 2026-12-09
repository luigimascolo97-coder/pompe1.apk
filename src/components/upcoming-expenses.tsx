// Home: prossime spese da affrontare (scadute + entro 30 giorni) con importo, fornitore e data.

import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { eur } from "@/src/lib/format";
import { Badge, Card, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

export interface UpcomingExpense {
  id: string;
  category: string;
  title: string;
  supplier?: string;
  amount: number;
  due_date: string;
  giorni: number;
  has_attachment?: boolean;
}

const daysLabel = (g: number) => (g < 0 ? `Scad. ${-g} gg` : g === 0 ? "Oggi" : g === 1 ? "Domani" : `Tra ${g} gg`);

export function UpcomingExpenses({ items, money }: { items: UpcomingExpense[]; money: (s: string) => string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const total = items.reduce((a, e) => a + (e.amount || 0), 0);
  const overdue = items.filter((e) => e.giorni < 0).reduce((a, e) => a + (e.amount || 0), 0);
  const week = items.filter((e) => e.giorni >= 0 && e.giorni <= 7).reduce((a, e) => a + (e.amount || 0), 0);

  return (
    <Card onPress={() => router.push("/spese")} style={{ gap: spacing.sm }} testID="home-prossime-spese">
      <View style={styles.head}>
        <MaterialCommunityIcons name="cash-clock" size={22} color={overdue ? colors.error : colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Prossime spese</Text>
          <Text style={styles.sub}>Prossimi 30 giorni · {items.length} da pagare</Text>
        </View>
        <Text style={styles.total} testID="home-prossime-spese-total">
          {money(eur(total))}
        </Text>
      </View>
      {overdue || week ? (
        <View style={styles.kpis}>
          {overdue ? <Badge label={`Scadute ${money(eur(overdue))}`} tone="error" testID="home-prossime-spese-scadute" /> : null}
          {week ? <Badge label={`Entro 7 giorni ${money(eur(week))}`} tone="warning" testID="home-prossime-spese-settimana" /> : null}
        </View>
      ) : null}
      {items.slice(0, 6).map((e) => (
        <View key={e.id} style={styles.row} testID={`home-spesa-${e.id}`}>
          <View style={styles.date}>
            <Text style={[styles.dateDay, { color: e.giorni < 0 ? colors.error : colors.onSurface }]}>{`${e.due_date.slice(8, 10)}/${e.due_date.slice(5, 7)}`}</Text>
            <Text style={[styles.dateRel, { color: e.giorni < 0 ? colors.error : e.giorni <= 7 ? colors.warning : colors.muted }]}>{daysLabel(e.giorni)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {e.supplier || e.category}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {[e.supplier ? e.category : "", e.title].filter(Boolean).join(" · ") || "—"}
            </Text>
          </View>
          {e.has_attachment ? <MaterialCommunityIcons name="paperclip" size={16} color={colors.muted} /> : null}
          <Text style={styles.amount}>{e.amount ? money(eur(e.amount)) : "—"}</Text>
        </View>
      ))}
      {items.length > 6 ? <Text style={styles.more}>+ altre {items.length - 6} · tocca per vederle tutte</Text> : null}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "800", textTransform: "uppercase" },
  total: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.xl },
  kpis: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.sm },
  date: { width: 72 },
  dateDay: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  dateRel: { fontSize: 11, fontWeight: "600" },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  amount: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.base },
  more: { color: colors.muted, fontSize: fontSizes.sm, textAlign: "center" },
}));
