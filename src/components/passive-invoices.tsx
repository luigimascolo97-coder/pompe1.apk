// Fatture passive (dai fornitori) e saldo attivo/passivo del mese e dell'anno.

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/lib/api";
import { eur, fmtDate, giorniLabel, daysUntil } from "@/src/lib/format";
import type { LedgerSummary, SupplierInvoice } from "@/src/lib/types";
import { Badge, Chip, ChipRow, EmptyState, ErrorBanner, FAB, Input, LoadingView } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

const STATUS: Record<string, { label: string; tone: "success" | "error" | "warning" }> = {
  pagata: { label: "Pagata", tone: "success" },
  scaduta: { label: "Scaduta", tone: "error" },
  da_pagare: { label: "Da pagare", tone: "warning" },
};
const FILTERS = [
  { value: "tutte", label: "Tutte" },
  { value: "da_pagare", label: "Da pagare" },
  { value: "scaduta", label: "Scadute" },
  { value: "pagata", label: "Pagate" },
];
const MONTHS = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];

// Saldo: emesso (attivo) meno ricevuto (passivo), IVA a parte. Mese corrente o anno intero.
export function LedgerCard() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [period, setPeriod] = useState<"mese" | "anno">("mese");
  const year = new Date().getFullYear();
  const q = useQuery({ queryKey: ["ledger", year], queryFn: () => api.get<LedgerSummary>(`/api/supplier-invoices/summary?year=${year}`) });
  if (!q.data) return null;
  const m = period === "mese" ? q.data.months[new Date().getMonth()] : q.data.totals;
  return (
    <View style={styles.ledger} testID="ledger-card">
      <View style={styles.rowBetween}>
        <Text style={styles.ledgerTitle}>{period === "mese" ? `${MONTHS[new Date().getMonth()]} ${year}` : `Anno ${year}`}</Text>
        <View style={styles.periodRow}>
          {(["mese", "anno"] as const).map((p) => (
            <Pressable key={p} onPress={() => setPeriod(p)} style={[styles.period, period === p && { backgroundColor: colors.brandPrimary }]} testID={`ledger-period-${p}`}>
              <Text style={[styles.periodText, { color: period === p ? colors.onBrandPrimary : colors.muted }]}>{p === "mese" ? "Mese" : "Anno"}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.ledgerRow}>
        <Cell label="Attivo" value={eur(m.attivo_imponibile)} sub={`IVA ${eur(m.attivo_iva)}`} color={colors.success} testID="ledger-attivo" />
        <Cell label="Passivo" value={eur(m.passivo_imponibile)} sub={`IVA ${eur(m.passivo_iva)}`} color={colors.error} testID="ledger-passivo" />
        <Cell label="Saldo" value={eur(m.saldo)} sub={`IVA da versare ${eur(m.iva_saldo)}`} color={m.saldo >= 0 ? colors.onSurface : colors.error} testID="ledger-saldo" />
      </View>
      <Text style={styles.note}>Importi senza IVA. Fatture emesse: IVA calcolata al 22%.</Text>
    </View>
  );
}

function Cell({ label, value, sub, color, testID }: { label: string; value: string; sub: string; color: string; testID: string }) {
  const styles = useStyles();
  return (
    <View style={{ flex: 1, gap: 2 }} testID={testID}>
      <Text style={styles.cellLabel}>{label}</Text>
      <Text style={[styles.cellValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.cellSub} numberOfLines={2}>
        {sub}
      </Text>
    </View>
  );
}

export function PassiveInvoices() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState("tutte");
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["supplier-invoices"], queryFn: () => api.get<SupplierInvoice[]>("/api/supplier-invoices") });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const daPagare = all.filter((s) => !s.paid).reduce((a, s) => a + s.total, 0);
  const list = useMemo(() => {
    const t = search.trim().toLowerCase();
    return all.filter((s) => (filter === "tutte" || s.status === filter) && (!t || [s.supplier, s.number].some((f) => f.toLowerCase().includes(t))));
  }, [all, filter, search]);

  return (
    <View style={{ flex: 1 }} testID="passive-invoices">
      <View style={styles.searchWrap}>
        <Input testID="sinv-search-input" placeholder="Cerca fornitore o numero…" value={search} onChangeText={setSearch} returnKeyType="search" clearButtonMode="while-editing" />
      </View>
      <ChipRow testID="sinv-filter-chips">
        {FILTERS.map((f) => (
          <Chip key={f.value} label={f.label} selected={filter === f.value} onPress={() => setFilter(f.value)} testID={`sinv-filter-${f.value}`} />
        ))}
      </ChipRow>
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Errore caricamento fatture fornitori" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(s) => s.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 130 + insets.bottom }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.brandPrimary} />}
          ListHeaderComponent={
            daPagare > 0 ? (
              <Text style={[styles.cellSub, { marginBottom: spacing.xs }]} testID="sinv-da-pagare">
                Da pagare ai fornitori: <Text style={{ color: colors.warning, fontWeight: "700" }}>{eur(daPagare)}</Text>
              </Text>
            ) : undefined
          }
          renderItem={({ item }) => {
            const g = daysUntil(item.due_date);
            return (
              <Pressable onPress={() => router.push(`/fattura-fornitore/${item.id}`)} style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]} testID={`sinv-card-${item.id}`}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.supplier}>{item.supplier}</Text>
                  <Text style={styles.cellSub}>
                    {item.number ? `N. ${item.number} · ` : ""}
                    {fmtDate(item.issue_date)}
                  </Text>
                  {!item.paid && g !== null ? <Text style={[styles.cellSub, item.status === "scaduta" && { color: colors.error }]}>Pagamento: {giorniLabel(g).toLowerCase()}</Text> : null}
                </View>
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  <Badge label={STATUS[item.status].label} tone={STATUS[item.status].tone} />
                  <Text style={styles.amount}>{eur(item.total)}</Text>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon="file-download-outline"
              title="Nessuna fattura fornitore"
              message={search || filter !== "tutte" ? "Nessun risultato per i filtri attivi" : "Fotografa o carica la prima fattura ricevuta"}
              actionLabel={search || filter !== "tutte" ? undefined : "Carica fattura"}
              onAction={search || filter !== "tutte" ? undefined : () => router.push("/fattura-fornitore/nuova")}
              testID="sinv-empty"
            />
          }
        />
      )}
      <FAB label="Fattura fornitore" icon="file-download-outline" onPress={() => router.push("/fattura-fornitore/nuova")} bottom={insets.bottom + 16} testID="sinv-new-fab" />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  ledger: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  ledgerTitle: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  ledgerRow: { flexDirection: "row", gap: spacing.md },
  periodRow: { flexDirection: "row", gap: 4 },
  period: { paddingHorizontal: 12, minHeight: 32, borderRadius: radius.pill, justifyContent: "center" },
  periodText: { fontSize: fontSizes.sm, fontWeight: "700" },
  cellLabel: { color: c.muted, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.5, fontWeight: "700" },
  cellValue: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  cellSub: { color: c.muted, fontSize: fontSizes.sm },
  note: { color: c.muted, fontSize: 11 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  searchWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  card: { flexDirection: "row", gap: spacing.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, borderRadius: 20, padding: spacing.lg },
  supplier: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  amount: { color: c.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
}));
