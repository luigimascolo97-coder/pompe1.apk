import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, fmtDate } from "@/src/lib/format";
import type { Settings } from "@/src/lib/types";
import { shareUsagePdf } from "@/src/lib/usage-pdf";
import { safeBack } from "@/src/navigation";
import { Button, Card, Chip, ChipRow, ErrorBanner, Header, LoadingView, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface Summary {
  year: number;
  total: number;
  paid_total: number;
  unpaid_total: number;
  count: number;
  categories: { category: string; total: number; paid: number; count: number }[];
  months: number[];
  items: { id: string; category: string; title: string; amount: number; due_date: string; paid: boolean; paid_date: string | null; has_attachment: boolean }[];
  years: number[];
}

const MESI = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

function summaryHtml(d: Summary, shop: Settings | undefined): string {
  const shopLines = [shop?.name, shop?.address, shop?.piva ? `P.IVA ${shop.piva}` : "", shop?.cf ? `C.F. ${shop.cf}` : ""].filter(Boolean).map((l) => esc(String(l)));
  const cats = d.categories
    .map((c) => `<tr><td>${esc(c.category)}</td><td class="num">${c.count}</td><td class="num">${eur(c.paid)}</td><td class="num">${eur(c.total - c.paid)}</td><td class="num"><b>${eur(c.total)}</b></td></tr>`)
    .join("");
  const items = d.items
    .map(
      (i) =>
        `<tr><td>${fmtDate(i.due_date)}</td><td>${esc(i.category)}</td><td>${esc(i.title || "")}</td><td>${i.paid ? `Pagata ${i.paid_date ? fmtDate(i.paid_date) : ""}` : "Da pagare"}</td><td>${i.has_attachment ? "Sì" : "—"}</td><td class="num">${eur(i.amount)}</td></tr>`,
    )
    .join("");
  const months = d.months.map((m, i) => `<td class="num">${MESI[i]}<br/><b>${m ? eur(m) : "—"}</b></td>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"/><title>Spese aziendali ${d.year}</title><style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #111; padding: 28px; font-size: 12px; }
    h1 { font-size: 20px; margin: 0 0 4px; text-transform: uppercase; }
    h2 { font-size: 14px; margin: 20px 0 6px; text-transform: uppercase; }
    .muted { color: #666; }
    .head { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 16px; }
    .kpis { display: flex; gap: 12px; }
    .kpi { flex: 1; border: 1px solid #ccc; border-radius: 6px; padding: 8px 10px; }
    .kpi b { font-size: 16px; display: block; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; border-bottom: 1px solid #111; padding: 6px 4px; font-size: 11px; text-transform: uppercase; }
    td { padding: 5px 4px; border-bottom: 1px solid #eee; }
    .num { text-align: right; white-space: nowrap; }
    table.months td { font-size: 10px; text-align: center; border: 1px solid #eee; }
    tfoot td { font-weight: bold; border-top: 2px solid #111; }
  </style></head><body>
    <div class="head">
      <div><h1>Spese aziendali ${d.year}</h1><div class="muted">Riepilogo per il commercialista</div></div>
      <div class="muted" style="text-align:right">${shopLines.join("<br/>")}</div>
    </div>
    <div class="kpis">
      <div class="kpi"><span class="muted">Totale anno</span><b>${eur(d.total)}</b></div>
      <div class="kpi"><span class="muted">Pagato</span><b>${eur(d.paid_total)}</b></div>
      <div class="kpi"><span class="muted">Da pagare</span><b>${eur(d.unpaid_total)}</b></div>
      <div class="kpi"><span class="muted">Voci</span><b>${d.count}</b></div>
    </div>
    <h2>Per categoria</h2>
    <table><thead><tr><th>Categoria</th><th class="num">Voci</th><th class="num">Pagato</th><th class="num">Da pagare</th><th class="num">Totale</th></tr></thead>
    <tbody>${cats || `<tr><td colspan="5" class="muted">Nessuna spesa</td></tr>`}</tbody>
    <tfoot><tr><td>Totale</td><td class="num">${d.count}</td><td class="num">${eur(d.paid_total)}</td><td class="num">${eur(d.unpaid_total)}</td><td class="num">${eur(d.total)}</td></tr></tfoot></table>
    <h2>Per mese (scadenza)</h2>
    <table class="months"><tr>${months}</tr></table>
    <h2>Dettaglio</h2>
    <table><thead><tr><th>Scadenza</th><th>Categoria</th><th>Descrizione</th><th>Stato</th><th>Allegato</th><th class="num">Importo</th></tr></thead><tbody>${items}</tbody></table>
    <p class="muted" style="margin-top:18px">Generato il ${new Date().toLocaleDateString("it-IT")}. Gli allegati (F24, bollette) sono consultabili nell'app.</p>
  </body></html>`;
}

export default function RiepilogoRoute() {
  return (
    <Protected>
      <Riepilogo />
    </Protected>
  );
}

function Riepilogo() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [year, setYear] = useState(new Date().getFullYear());
  const [printing, setPrinting] = useState(false);

  const q = useQuery({ queryKey: ["expenses-summary", year], queryFn: () => api.get<Summary>(`/api/expenses/summary?year=${year}`) });
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });
  const d = q.data;
  const years = Array.from(new Set([...(d?.years ?? []), new Date().getFullYear(), year])).sort((a, b) => b - a);
  const maxMonth = Math.max(1, ...(d?.months ?? [0]));

  const pdf = async () => {
    if (!d) return;
    setPrinting(true);
    try {
      await shareUsagePdf(summaryHtml(d, settings.data), `Spese aziendali ${d.year}`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "PDF non generato", "error");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Screen testID="riepilogo-screen">
      <Header title={`Spese ${year}`} subtitle="Riepilogo annuale per categoria" onBack={() => safeBack(router)} />
      <ChipRow testID="riepilogo-years">
        {years.map((y) => (
          <Chip key={y} label={String(y)} selected={y === year} onPress={() => setYear(y)} testID={`riepilogo-year-${y}`} />
        ))}
      </ChipRow>
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError || !d ? (
        <ErrorBanner message="Impossibile caricare il riepilogo" onRetry={() => q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
        >
          <View style={styles.kpis}>
            <View style={styles.kpi} testID="riepilogo-total">
              <Text style={styles.sub}>Totale anno</Text>
              <Text style={styles.kpiValue}>{eur(d.total)}</Text>
            </View>
            <View style={styles.kpi} testID="riepilogo-paid">
              <Text style={styles.sub}>Pagato</Text>
              <Text style={[styles.kpiValue, { color: colors.success }]}>{eur(d.paid_total)}</Text>
            </View>
            <View style={styles.kpi} testID="riepilogo-unpaid">
              <Text style={styles.sub}>Da pagare</Text>
              <Text style={[styles.kpiValue, { color: d.unpaid_total ? colors.warning : colors.muted }]}>{eur(d.unpaid_total)}</Text>
            </View>
          </View>
          <Button label="PDF per il commercialista" icon="file-pdf-box" onPress={pdf} loading={printing} disabled={!d.count} testID="riepilogo-pdf-button" />

          <Card style={{ gap: spacing.sm }} testID="riepilogo-categories">
            <Text style={styles.title}>Per categoria</Text>
            {d.categories.length === 0 ? <Text style={styles.sub}>Nessuna spesa registrata nel {year}</Text> : null}
            {d.categories.map((c) => (
              <View key={c.category} style={{ gap: 4 }} testID={`riepilogo-cat-${c.category.replace(/[^a-z0-9]+/gi, "-")}`}>
                <View style={styles.rowBetween}>
                  <Text style={styles.name} numberOfLines={1}>
                    {c.category} <Text style={styles.sub}>· {c.count}</Text>
                  </Text>
                  <Text style={styles.amount}>{eur(c.total)}</Text>
                </View>
                <View style={styles.bar}>
                  <View style={[styles.barFill, { width: `${d.total ? (c.total / d.total) * 100 : 0}%`, backgroundColor: colors.brandPrimary }]} />
                </View>
                {c.total - c.paid > 0 ? <Text style={styles.sub}>Da pagare {eur(c.total - c.paid)}</Text> : null}
              </View>
            ))}
          </Card>

          <Card style={{ gap: spacing.sm }} testID="riepilogo-months">
            <Text style={styles.title}>Per mese</Text>
            <View style={styles.months}>
              {d.months.map((m, i) => (
                <View key={MESI[i]} style={styles.month}>
                  <View style={styles.monthTrack}>
                    <View style={{ height: `${(m / maxMonth) * 100}%`, backgroundColor: m ? colors.brandPrimary : "transparent", borderRadius: 4 }} />
                  </View>
                  <Text style={styles.monthLabel}>{MESI[i]}</Text>
                </View>
              ))}
            </View>
          </Card>
        </ScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  kpis: { flexDirection: "row", gap: spacing.sm },
  kpi: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md, gap: 2 },
  kpiValue: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, textTransform: "uppercase" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700", flex: 1 },
  sub: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "400" },
  amount: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.base },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 4 },
  months: { flexDirection: "row", gap: 4, alignItems: "flex-end" },
  month: { flex: 1, alignItems: "center", gap: 4 },
  monthTrack: { height: 90, width: "100%", justifyContent: "flex-end", backgroundColor: colors.surface, borderRadius: 4 },
  monthLabel: { color: colors.muted, fontSize: 10 },
}));
