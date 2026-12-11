// Piano spese annuale: grafico mese per mese (pagate, da pagare, previste dalle spese fisse) e lista delle scadenze.

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, fmtDate } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import { Badge, Card, ErrorBanner, Header, IconButton, LoadingView, SectionTitle } from "@/src/components/ui";
import { YearChips } from "@/src/components/year-chips";
import { setYear, useYear } from "@/src/lib/year";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface PlanItem {
  expense_id: string;
  category: string;
  title: string;
  supplier: string;
  amount: number;
  due_date: string;
  status: "pagata" | "da_pagare" | "scaduta" | "prevista";
  recurrence: string;
  from_invoice: boolean;
}
interface Plan {
  year: number;
  months: { month: number; pagata: number; da_pagare: number; prevista: number }[];
  totals: { pagata: number; da_pagare: number; prevista: number; anno: number };
  items: PlanItem[];
}

const MESI = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];
const MESI_LUNGHI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
const STATUS: Record<PlanItem["status"], { label: string; tone: "success" | "warning" | "error" | "neutral" }> = {
  pagata: { label: "Pagata", tone: "success" },
  da_pagare: { label: "Da pagare", tone: "warning" },
  scaduta: { label: "Scaduta", tone: "error" },
  prevista: { label: "Prevista", tone: "neutral" },
};

export default function PianoSpeseRoute() {
  return (
    <Protected>
      <PianoSpese />
    </Protected>
  );
}

function PianoSpese() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const year = useYear();
  const q = useQuery({ queryKey: ["expenses-plan", year], queryFn: () => api.get<Plan>(`/api/expenses/plan?year=${year}`) });
  const p = q.data;
  const max = Math.max(1, ...(p?.months ?? []).map((m) => m.pagata + m.da_pagare + m.prevista));
  const seg = [
    { key: "pagata" as const, color: colors.success, label: "Pagate" },
    { key: "da_pagare" as const, color: colors.warning, label: "Da pagare" },
    { key: "prevista" as const, color: colors.muted, label: "Previste" },
  ];

  return (
    <View style={styles.screen} testID="piano-spese-screen">
      <Header
        title="Piano spese"
        subtitle={p ? `Totale ${year}: ${eur(p.totals.anno)}` : `Anno ${year}`}
        onBack={() => safeBack(router)}
        right={
          <View style={{ flexDirection: "row" }}>
            <IconButton icon="chevron-left" onPress={() => setYear(year - 1)} testID="piano-prev-year" />
            <IconButton icon="chevron-right" onPress={() => setYear(year + 1)} testID="piano-next-year" />
          </View>
        }
      />
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <YearChips testID="piano-year" />
      </View>
      {q.isLoading ? (
        <LoadingView />
      ) : !p ? (
        <ErrorBanner message="Piano spese non pronto: tocca Riprova" onRetry={() => q.refetch()} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.brandPrimary} />}>
          <Card style={{ gap: spacing.md }} testID="piano-chart">
            <View style={styles.totals}>
              {seg.map((s) => (
                <View key={s.key} style={{ flex: 1 }}>
                  <View style={styles.legendRow}>
                    <View style={[styles.dot, { backgroundColor: s.color }]} />
                    <Text style={styles.legend}>{s.label}</Text>
                  </View>
                  <Text style={styles.totalValue} testID={`piano-total-${s.key}`}>
                    {eur(p.totals[s.key])}
                  </Text>
                </View>
              ))}
            </View>
            <View style={styles.chart}>
              {p.months.map((m) => {
                const tot = m.pagata + m.da_pagare + m.prevista;
                return (
                  <View key={m.month} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      {seg.map((s) => (m[s.key] > 0 ? <View key={s.key} style={{ height: `${(m[s.key] / max) * 100}%`, backgroundColor: s.color, borderRadius: 3 }} /> : null))}
                    </View>
                    <Text style={styles.barLabel}>{MESI[m.month - 1]}</Text>
                    <Text style={styles.barValue} numberOfLines={1} adjustsFontSizeToFit>
                      {tot ? Math.round(tot) : ""}
                    </Text>
                  </View>
                );
              })}
            </View>
            <Text style={styles.sub}>Le spese fisse (mensili, annuali…) vengono proiettate in automatico fino a fine anno.</Text>
          </Card>

          {p.months
            .filter((m) => m.pagata + m.da_pagare + m.prevista > 0)
            .map((m) => {
              const key = `${year}-${String(m.month).padStart(2, "0")}`;
              const items = p.items.filter((i) => i.due_date.startsWith(key));
              return (
                <View key={m.month} style={{ gap: spacing.sm }} testID={`piano-month-${m.month}`}>
                  <SectionTitle>
                    {MESI_LUNGHI[m.month - 1]} · {eur(m.pagata + m.da_pagare + m.prevista)}
                  </SectionTitle>
                  {items.map((i, idx) => (
                    <Card key={`${i.expense_id}-${i.due_date}-${idx}`} onPress={() => router.push("/spese")}>
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.title}>{i.title || i.category}</Text>
                          <Text style={styles.sub}>
                            {fmtDate(i.due_date)} · {i.category}
                            {i.supplier ? ` · ${i.supplier}` : ""}
                            {i.recurrence !== "none" ? " · fissa" : ""}
                            {i.from_invoice ? " · fattura ricevuta" : ""}
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end", gap: 4 }}>
                          <Badge label={STATUS[i.status].label} tone={STATUS[i.status].tone} />
                          <Text style={styles.amount}>{eur(i.amount)}</Text>
                        </View>
                      </View>
                    </Card>
                  ))}
                </View>
              );
            })}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  totals: { flexDirection: "row", gap: spacing.sm },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legend: { color: c.muted, fontSize: fontSizes.sm, fontWeight: "600" },
  totalValue: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg, color: c.onSurface },
  chart: { flexDirection: "row", alignItems: "flex-end", height: 170, gap: 4 },
  barCol: { flex: 1, alignItems: "center", height: "100%" },
  barTrack: { flex: 1, width: "70%", justifyContent: "flex-end", gap: 1, backgroundColor: c.surfaceTertiary, borderRadius: radius.sm, overflow: "hidden" },
  barLabel: { fontSize: 10, color: c.muted, marginTop: 4 },
  barValue: { fontSize: 9, color: c.muted, height: 12 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  amount: { fontFamily: fonts.displayBold, fontSize: fontSizes.base, color: c.onSurface },
}));
