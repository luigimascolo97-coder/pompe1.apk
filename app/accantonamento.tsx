import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, fmtDate } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import { Badge, Button, Card, ErrorBanner, Header, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface Due {
  category: string;
  title: string;
  amount: number;
  due_date: string;
  projected: boolean;
}
interface Plan {
  this_month: number;
  overdue_total: number;
  overdue: Due[];
  year_total: number;
  missing_amounts: number;
  months: { month: string; label: string; set_aside: number; due_total: number; due: Due[] }[];
}

export default function AccantonamentoRoute() {
  return (
    <Protected>
      <Accantonamento />
    </Protected>
  );
}

function Accantonamento() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const q = useQuery({ queryKey: ["tax-plan"], queryFn: () => api.get<Plan>("/api/taxes/plan") });
  const d = q.data;
  const max = Math.max(1, ...(d?.months ?? []).map((m) => m.set_aside));

  return (
    <Screen testID="accantonamento-screen">
      <Header title="Accantonamento tasse" subtitle="Quanto mettere da parte ogni mese per gli F24" onBack={() => safeBack(router)} />
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError || !d ? (
        <ErrorBanner message="Impossibile calcolare l'accantonamento" onRetry={() => q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
        >
          <Card style={{ gap: spacing.xs }} testID="accantonamento-now">
            <Text style={styles.sub}>Metti da parte questo mese</Text>
            <Text style={styles.big} testID="accantonamento-now-value">
              {eur(d.this_month)}
            </Text>
            <Text style={styles.sub}>Ogni tassa è divisa sui mesi che mancano alla scadenza; le rate che si ripetono sono già calcolate per i prossimi 12 mesi ({eur(d.year_total)} in totale).</Text>
          </Card>

          {d.overdue_total > 0 ? (
            <Card style={{ gap: spacing.xs, borderColor: colors.error }} testID="accantonamento-overdue">
              <View style={styles.head}>
                <MaterialCommunityIcons name="alert-circle-outline" size={22} color={colors.error} />
                <Text style={[styles.name, { flex: 1, color: colors.error }]}>Già scadute da pagare: {eur(d.overdue_total)}</Text>
              </View>
              {d.overdue.map((o, i) => (
                <Text key={`${o.category}-${o.due_date}-${i}`} style={styles.sub}>
                  {fmtDate(o.due_date)} · {o.category}
                  {o.title ? ` · ${o.title}` : ""} · {eur(o.amount)}
                </Text>
              ))}
            </Card>
          ) : null}

          {d.missing_amounts > 0 ? (
            <Text style={[styles.sub, { color: colors.warning }]} testID="accantonamento-missing">
              {d.missing_amounts} scadenze senza importo: inseriscilo in Spese per un calcolo preciso.
            </Text>
          ) : null}

          {d.year_total === 0 && d.overdue_total === 0 ? (
            <Card style={{ gap: spacing.sm }} testID="accantonamento-empty">
              <Text style={styles.name}>Nessuna tassa in programma</Text>
              <Text style={styles.sub}>Aggiungi IVA, IRPEF, IMU, TARI e contributi con importo e ricorrenza in Spese e scadenze.</Text>
              <Button label="Vai a Spese" icon="cash-clock" size="sm" onPress={() => router.push("/spese")} testID="accantonamento-go-spese" />
            </Card>
          ) : (
            <Card style={{ gap: spacing.md }} testID="accantonamento-months">
              <Text style={styles.title}>Prossimi 12 mesi</Text>
              {d.months.map((m, i) => (
                <View key={m.month} style={{ gap: 4 }} testID={`accantonamento-month-${m.month}`}>
                  <View style={styles.head}>
                    <Text style={[styles.name, { flex: 1 }, i === 0 && { color: colors.brandPrimary }]}>{m.label}</Text>
                    <Text style={styles.amount}>{eur(m.set_aside)}</Text>
                  </View>
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${(m.set_aside / max) * 100}%`, backgroundColor: i === 0 ? colors.brandPrimary : colors.muted }]} />
                  </View>
                  {m.due.map((x, j) => (
                    <View key={`${x.category}-${x.due_date}-${j}`} style={styles.head}>
                      <Text style={[styles.sub, { flex: 1 }]} numberOfLines={1}>
                        Scade {fmtDate(x.due_date)} · {x.category}
                        {x.title ? ` · ${x.title}` : ""}
                      </Text>
                      {x.projected ? <Badge label="Stimata" tone="neutral" /> : null}
                      <Text style={styles.sub}>{x.amount ? eur(x.amount) : "—"}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </Card>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  big: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 36 },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, textTransform: "uppercase" },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  amount: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.base },
  bar: { height: 6, borderRadius: radius.sm, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 6, borderRadius: radius.sm },
}));
