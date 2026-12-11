// Grafici e Analisi AI: entrate vs uscite e margine, uscite per categoria, attività e costi per mezzo/trattore,
// scorte Officina vs Furgone. Su ogni grafico "Analizza con Diesel AI" (sola lettura, voce opzionale).
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { loadFlows, PERIOD_LABELS, periodStart, totals, type Period } from "@/src/lib/finance";
import { HBars, MonthBars } from "@/src/components/bar-chart";
import { AiAdviceBox } from "@/src/components/ai-advice-box";
import { Button, Card, Chip, ChipRow, Header, LoadingView, Screen } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

type Rec = Record<string, unknown>;
const MESI = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];

export default function GraficiRoute() {
  return (
    <Protected>
      <Grafici />
    </Protected>
  );
}

function Grafici() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState<Period>("anno");
  const flowsQ = useQuery({ queryKey: ["flows"], queryFn: loadFlows });
  const jobsQ = useQuery({ queryKey: ["jobs"], queryFn: () => api.get<Rec[]>("/api/jobs") });
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Rec[]>("/api/vehicles") });
  const partsQ = useQuery({ queryKey: ["parts", "tutti"], queryFn: () => api.get<Rec[]>("/api/parts?warehouse=tutti") });

  const flows = useMemo(() => (flowsQ.data?.flows ?? []).filter((f) => f.date >= periodStart(period)), [flowsQ.data, period]);
  const t = useMemo(() => totals(flows), [flows]);

  // ultimi 12 mesi (o del periodo) entrate vs uscite
  const months = useMemo(() => {
    const now = new Date();
    const n = period === "mese" ? 1 : period === "trimestre" ? 3 : 12;
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const of = (k: "in" | "out") => (flowsQ.data?.flows ?? []).filter((f) => f.kind === k && f.date.startsWith(key)).reduce((a, f) => a + f.amount, 0);
      return { label: MESI[d.getMonth()], key, a: of("in"), b: of("out") };
    });
  }, [flowsQ.data, period]);

  // attività e costi per mezzo / trattore: lavori (ricavi) + costi flotta
  const perVehicle = useMemo(() => {
    const m = new Map<string, { jobs: number; revenue: number; costs: number }>();
    const start = periodStart(period);
    for (const j of jobsQ.data ?? []) {
      const name = String(j.vehicle || "").trim();
      if (!name || String(j.created_at ?? j.scheduled_date ?? "") < start) continue;
      const r = m.get(name) ?? { jobs: 0, revenue: 0, costs: 0 };
      r.jobs++;
      r.revenue += Number(j.price) || 0;
      m.set(name, r);
    }
    for (const f of flows.filter((x) => x.source === "fleet")) {
      const name = String(f.raw.vehicle_name ?? "Mezzo");
      const r = m.get(name) ?? { jobs: 0, revenue: 0, costs: 0 };
      r.costs += f.amount;
      m.set(name, r);
    }
    return [...m.entries()].map(([name, r]) => ({ name, ...r })).sort((a, b) => b.revenue + b.costs - (a.revenue + a.costs)).slice(0, 12);
  }, [jobsQ.data, flows, period]);

  const stock = useMemo(() => {
    const names = new Map((vehiclesQ.data ?? []).map((v) => [String(v.id), String(v.name)]));
    const m = new Map<string, { pcs: number; value: number }>();
    for (const p of partsQ.data ?? []) {
      const w = p.vehicle_id ? names.get(String(p.vehicle_id)) ?? "Furgone" : "Officina";
      const r = m.get(w) ?? { pcs: 0, value: 0 };
      r.pcs += Number(p.quantity) || 0;
      r.value += (Number(p.quantity) || 0) * (Number(p.purchase_price) || 0);
      m.set(w, r);
    }
    return [...m.entries()].map(([w, r]) => ({ w, ...r }));
  }, [partsQ.data, vehiclesQ.data]);

  if (flowsQ.isLoading) return <Screen><LoadingView /></Screen>;
  return (
    <Screen testID="grafici-screen">
      <Header title="Grafici e Analisi AI" subtitle={PERIOD_LABELS[period]} onBack={() => safeBack(router)} />
      <ChipRow>
        {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
          <Chip key={p} label={PERIOD_LABELS[p]} selected={period === p} onPress={() => setPeriod(p)} testID={`grafici-period-${p}`} />
        ))}
      </ChipRow>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }}>
        <Card style={{ gap: spacing.md }}>
          <Text style={styles.title}>Entrate vs Uscite · margine {Math.round(t.margin).toLocaleString("it-IT")} €</Text>
          <MonthBars months={months} testID="chart-flows" />
          <AiAdviceBox label="Analizza con Diesel AI" topic="Analizza entrate, uscite e margine netto mese per mese: picchi di spesa e cali di margine." data={() => ({ periodo: PERIOD_LABELS[period], totali: t, mesi: months })} testID="ai-flows" />
        </Card>
        <Card style={{ gap: spacing.md }}>
          <Text style={styles.title}>Uscite per categoria</Text>
          <HBars rows={t.cats.map((c) => ({ label: c.cat, value: c.amount, note: `${c.pct}%` }))} testID="chart-cats" />
          <AiAdviceBox label="Analizza con Diesel AI" topic="Analizza la ripartizione delle uscite: quanto pesano Ricambi & Ferramenta, utenze (Recharge, Convergenza SpA), commercialista (Dott. Carmine Aquino), flotta/gasolio; aumenti e risparmi possibili." data={() => ({ periodo: PERIOD_LABELS[period], categorie: t.cats, fornitori: topSuppliers(flows) })} testID="ai-cats" />
        </Card>
        <Card style={{ gap: spacing.md }}>
          <Text style={styles.title}>Attività e costi per mezzo / trattore</Text>
          <HBars rows={perVehicle.map((v) => ({ label: `${v.name} · ${v.jobs} lavori`, value: v.revenue - v.costs, note: `ricavi ${Math.round(v.revenue)} € · costi ${Math.round(v.costs)} €`, color: v.revenue - v.costs >= 0 ? colors.success : colors.error }))} testID="chart-vehicles" />
          <AiAdviceBox label="Analizza con Diesel AI" topic="Analizza attività e costi per mezzo e trattore (es. Fiat 70-66): mezzi più redditizi, costi anomali, interventi ricorrenti." data={() => perVehicle} testID="ai-vehicles" />
        </Card>
        <Card style={{ gap: spacing.md }}>
          <Text style={styles.title}>Scorte Magazzino Officina vs Furgone</Text>
          <HBars rows={stock.map((s) => ({ label: `${s.w} · ${Math.round(s.pcs)} pz`, value: s.value, color: s.w === "Officina" ? colors.brandPrimary : colors.info }))} testID="chart-stock" />
          <AiAdviceBox label="Analizza con Diesel AI" topic="Confronta le scorte di Officina e Furgone: cosa manca sul furgone, capitale fermo, ricambi da spostare o riordinare." data={() => stock} testID="ai-stock" />
        </Card>
        <Button label="Margini (guadagno sui ricambi)" icon="cash-multiple" variant="secondary" onPress={() => router.push("/margini")} testID="grafici-margini" />
      </ScrollView>
    </Screen>
  );
}

function topSuppliers(flows: { kind: string; party: string; amount: number }[]) {
  const m = new Map<string, number>();
  for (const f of flows) if (f.kind === "out" && f.party) m.set(f.party, (m.get(f.party) ?? 0) + f.amount);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
}

const useStyles = makeStyles((c) => ({
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
}));
