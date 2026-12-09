// Dashboard economica: incassato / emesso / da incassare per mese, margini per lavoro e tipo, confronto mesi, segnalazioni.

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, WORK_TYPE_LABELS } from "@/src/lib/format";
import type { Customer } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { Badge, Card, Chip, ErrorBanner, Header, LoadingView, Screen, SectionTitle, SelectSheet } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface MRow { job_id: string; customer_name: string; vehicle: string; work_type: string; month: string; price: number; parts_cost: number; external_costs: number; labor_cost: number; margin: number; margin_pct: number | null; complete: boolean; missing: string[] }
interface Sum { jobs: number; ricavi: number; margine: number; incompleti: number }
interface Econ {
  series: ({ month: string; emesso: number; incassato: number; da_incassare: number } & Record<string, number | string>)[];
  compare: { current: Sum & { emesso: number; incassato: number }; previous: Sum & { emesso: number; incassato: number } };
  totals: Sum;
  by_work_type: (Sum & { work_type: string })[];
  top_jobs: MRow[];
  low_jobs: MRow[];
  stale_parts: { id: string; name: string; code: string; quantity: number; value: number }[];
  slow_payers: { customer_id: string; customer_name: string; overdue: number; max_days: number; invoices: number }[];
}

const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const mLabel = (m: string) => `${MESI[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const PERIODS = [
  { key: "3", label: "3 mesi" },
  { key: "6", label: "6 mesi" },
  { key: "12", label: "12 mesi" },
];
const STATUSES = [
  { key: "", label: "Tutte" },
  { key: "pagata", label: "Pagate" },
  { key: "da_pagare", label: "Da pagare" },
  { key: "scaduta", label: "Scadute" },
];

export default function EconomiaRoute() {
  return (
    <Protected>
      <Economia />
    </Protected>
  );
}

function monthsBack(n: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - (n - 1));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function Economia() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState("6");
  const [status, setStatus] = useState("");
  const [workType, setWorkType] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [picker, setPicker] = useState(false);
  const customersQ = useQuery({ queryKey: ["customers"], queryFn: () => api.get<Customer[]>("/api/customers") });
  const qs = `start=${monthsBack(Number(period))}&invoice_status=${status}&work_type=${workType}&customer_id=${customer?.id ?? ""}`;
  const q = useQuery({ queryKey: ["economics", qs], queryFn: () => api.get<Econ>(`/api/stats/economics?${qs}`), placeholderData: keepPreviousData });
  const d = q.data;
  const max = Math.max(1, ...(d?.series ?? []).map((r) => Math.max(r.emesso, r.incassato)));

  const delta = (a: number, b: number) => {
    if (!b) return a ? "nuovo" : "=";
    const p = Math.round(((a - b) / Math.abs(b)) * 100);
    return `${p > 0 ? "+" : ""}${p}%`;
  };
  const JobRow = ({ r }: { r: MRow }) => (
    <Pressable onPress={() => router.push(`/lavoro/${r.job_id}`)} style={styles.row} testID={`econ-job-${r.job_id}`}>
      <View style={{ flex: 1 }}>
        <Text style={styles.name} numberOfLines={1}>{r.customer_name} · {r.vehicle || WORK_TYPE_LABELS[r.work_type] || r.work_type}</Text>
        <Text style={styles.sub} numberOfLines={2}>
          Prezzo {eur(r.price)} − ricambi {eur(r.parts_cost)} − esterni {eur(r.external_costs)} − manodopera {eur(r.labor_cost)}
        </Text>
        {!r.complete ? <Text style={[styles.sub, { color: colors.warning }]}>Margine non completo: manca {r.missing.join(", ")}</Text> : null}
      </View>
      <Text style={[styles.money, { color: r.margin < 0 ? colors.error : colors.success }]}>{eur(r.margin)}</Text>
    </Pressable>
  );

  return (
    <Screen testID="economia-screen">
      <Header title="Economia" subtitle={customer ? customer.name : "Incassi, fatturato e margini"} onBack={() => safeBack(router)} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }}>
        <View style={styles.chips}>
          {PERIODS.map((p) => <Chip key={p.key} label={p.label} selected={period === p.key} onPress={() => setPeriod(p.key)} testID={`econ-period-${p.key}`} />)}
          <Chip label={customer ? customer.name : "Tutti i clienti"} selected={!!customer} onPress={() => (customer ? setCustomer(null) : setPicker(true))} testID="econ-customer" />
        </View>
        <View style={styles.chips}>
          {STATUSES.map((s) => <Chip key={s.key || "all"} label={s.label} selected={status === s.key} onPress={() => setStatus(s.key)} testID={`econ-status-${s.key || "all"}`} />)}
        </View>
        <View style={styles.chips}>
          <Chip label="Ogni lavoro" selected={!workType} onPress={() => setWorkType("")} testID="econ-type-all" />
          {Object.entries(WORK_TYPE_LABELS).map(([k, l]) => <Chip key={k} label={String(l)} selected={workType === k} onPress={() => setWorkType(k)} testID={`econ-type-${k}`} />)}
        </View>
        {q.isLoading ? <LoadingView /> : q.isError ? <ErrorBanner message={q.error instanceof Error ? q.error.message : "Errore"} onRetry={() => q.refetch()} /> : d ? (
          <>
            <View style={styles.kpis}>
              {([["Incassato", "incassato"], ["Emesso", "emesso"], ["Margine", "margine"]] as const).map(([label, k]) => (
                <Card key={k} style={styles.kpi} testID={`econ-kpi-${k}`}>
                  <Text style={styles.sub}>{label} questo mese</Text>
                  <Text style={styles.big}>{eur(d.compare.current[k])}</Text>
                  <Text style={styles.sub}>vs mese prima {eur(d.compare.previous[k])} ({delta(d.compare.current[k], d.compare.previous[k])})</Text>
                </Card>
              ))}
            </View>
            {d.compare.current.incompleti ? (
              <Text style={[styles.sub, { color: colors.warning }]} testID="econ-incomplete">
                ⚠️ {d.compare.current.incompleti} lavori di questo mese hanno il margine non completo (mancano ore, costo orario o costi dei ricambi).
              </Text>
            ) : null}

            <SectionTitle>Per mese</SectionTitle>
            <Card style={{ gap: spacing.sm }} testID="econ-series">
              {d.series.map((r) => (
                <View key={r.month} style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.name}>{mLabel(r.month)}</Text>
                    <Text style={styles.sub}>da incassare {eur(r.da_incassare)}</Text>
                  </View>
                  <View style={[styles.bar, { width: `${(r.emesso / max) * 100}%`, backgroundColor: colors.info }]} />
                  <View style={[styles.bar, { width: `${(r.incassato / max) * 100}%`, backgroundColor: colors.success }]} />
                  <Text style={styles.sub}>Emesso {eur(r.emesso)} · Incassato {eur(r.incassato)} · Margine {eur(Number(r.margine_margine) || 0)}{Number(r.margine_incompleti) ? " (non completo)" : ""}</Text>
                </View>
              ))}
            </Card>

            <SectionTitle>Margine per tipo di lavoro</SectionTitle>
            <Card style={{ gap: 0 }}>
              {d.by_work_type.length === 0 ? <Text style={styles.sub}>Nessun lavoro con prezzo nel periodo.</Text> : null}
              {d.by_work_type.map((t) => (
                <View key={t.work_type} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{WORK_TYPE_LABELS[t.work_type] ?? t.work_type}</Text>
                    <Text style={styles.sub}>{t.jobs} {t.jobs === 1 ? "lavoro" : "lavori"} · ricavi {eur(t.ricavi)}{t.incompleti ? ` · ${t.incompleti} non ${t.incompleti === 1 ? "completo" : "completi"}` : ""}</Text>
                  </View>
                  <Text style={[styles.money, { color: t.margine < 0 ? colors.error : colors.onSurface }]}>{eur(t.margine)}</Text>
                </View>
              ))}
            </Card>

            <SectionTitle>Lavori più redditizi</SectionTitle>
            <Card style={{ gap: 0 }}>{d.top_jobs.length ? d.top_jobs.map((r) => <JobRow key={r.job_id} r={r} />) : <Text style={styles.sub}>Nessun lavoro nel periodo.</Text>}</Card>

            <SectionTitle>Margine basso o negativo</SectionTitle>
            <Card style={{ gap: 0 }} testID="econ-low">{d.low_jobs.length ? d.low_jobs.map((r) => <JobRow key={r.job_id} r={r} />) : <Text style={styles.sub}>Nessun lavoro sotto il 20% di margine.</Text>}</Card>

            <SectionTitle>Clienti con pagamenti lenti</SectionTitle>
            <Card style={{ gap: 0 }} testID="econ-slow">
              {d.slow_payers.length ? d.slow_payers.map((c) => (
                <View key={c.customer_id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{c.customer_name}</Text>
                    <Text style={styles.sub}>{c.invoices} fatture scadute · fino a {c.max_days} giorni di ritardo</Text>
                  </View>
                  <Text style={[styles.money, { color: colors.error }]}>{eur(c.overdue)}</Text>
                </View>
              )) : <Text style={styles.sub}>Nessun cliente in ritardo.</Text>}
            </Card>

            <SectionTitle>Ricambi fermi (nessuna uscita da 4 mesi)</SectionTitle>
            <Card style={{ gap: 0 }} testID="econ-stale">
              {d.stale_parts.length ? d.stale_parts.map((p) => (
                <Pressable key={p.id} style={styles.row} onPress={() => router.push(`/ricambio/${p.id}`)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.sub}>{p.code} · {p.quantity} pz</Text>
                  </View>
                  {p.value ? <Text style={styles.money}>{eur(p.value)}</Text> : <Badge label="costo mancante" tone="neutral" />}
                </Pressable>
              )) : <Text style={styles.sub}>Nessun ricambio fermo.</Text>}
            </Card>
          </>
        ) : null}
      </ScrollView>
      <SelectSheet
        visible={picker}
        title="Filtra per cliente"
        options={(customersQ.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
        value={customer?.id ?? null}
        onSelect={(v) => setCustomer((customersQ.data ?? []).find((c) => c.id === v) ?? null)}
        onClose={() => setPicker(false)}
        searchable
        testID="econ-customer-picker"
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  kpis: { gap: spacing.sm },
  kpi: { gap: 2 },
  big: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xxl },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  money: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bar: { height: 8, borderRadius: radius.sm, minWidth: 2 },
}));
