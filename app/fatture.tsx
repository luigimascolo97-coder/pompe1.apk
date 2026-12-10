import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, fmtDate, giorniLabel, INVOICE_STATUS_LABELS, isValidDateStr, todayStr } from "@/src/lib/format";
import type { Invoice, Settings } from "@/src/lib/types";
import { Badge, Chip, ChipRow, EmptyState, ErrorBanner, FAB, Header, IconButton, Input, LoadingView, MiniBar } from "@/src/components/ui";
import { sendPaymentReminder } from "@/src/lib/whatsapp";
import { LedgerCard, PassiveInvoices } from "@/src/components/passive-invoices";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

const FILTERS: { value: string; label: string }[] = [
  { value: "tutte", label: "Tutte" },
  { value: "in_attesa", label: "In attesa" },
  { value: "scaduta", label: "Scadute" },
  { value: "pagata", label: "Pagate" },
];

function daysUntil(d: string | null): number | null {
  if (!d || !isValidDateStr(d)) return null;
  const due = new Date(`${d}T00:00:00`);
  const today = new Date(`${todayStr()}T00:00:00`);
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

export default function FattureScreen() {
  return (
    <Protected>
      <Fatture />
    </Protected>
  );
}

function Fatture() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [filter, setFilter] = useState("tutte");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"attive" | "passive">("attive");

  const q = useQuery({ queryKey: ["invoices"], queryFn: () => api.get<Invoice[]>("/api/invoices") });

  const all = useMemo(() => q.data ?? [], [q.data]);
  const summary = useMemo(() => {
    const emesso = all.reduce((acc, i) => acc + i.amount, 0);
    const da_incassare = all.reduce((acc, i) => acc + Math.max(i.amount - i.paid_amount, 0), 0);
    const scadute = all.filter((i) => i.status === "scaduta");
    return { emesso, da_incassare, scaduteCount: scadute.length, scaduteAmount: scadute.reduce((acc, i) => acc + Math.max(i.amount - i.paid_amount, 0), 0) };
  }, [all]);

  const filtered = useMemo(() => {
    let list = all;
    if (filter !== "tutte") list = list.filter((i) => i.status === filter);
    const s = search.trim().toLowerCase();
    if (s) list = list.filter((i) => [i.number, i.customer_name].some((f) => (f ?? "").toLowerCase().includes(s)));
    return list;
  }, [all, filter, search]);

  return (
    <Protected>
      <View style={styles.screen} testID="fatture-screen">
        <Header
          title="Fatture"
          subtitle={tab === "attive" ? "Fatturato attivo: fatture emesse" : "Fatturato passivo: fatture dei fornitori"}
          onBack={() => safeBack(router)}
          right={tab === "attive" ? <IconButton icon="file-upload-outline" onPress={() => router.push("/importa-fattura")} testID="importa-fattura-button" tone="brand" /> : undefined}
        />
        <View style={styles.tabs} testID="fatture-tabs">
          {(["attive", "passive"] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && { backgroundColor: colors.brandPrimary }]} testID={`fatture-tab-${t}`} accessibilityRole="tab">
              <Text style={[styles.tabText, { color: tab === t ? colors.onBrandPrimary : colors.onSurfaceSecondary }]}>{t === "attive" ? "Attive (emesse)" : "Passive (fornitori)"}</Text>
            </Pressable>
          ))}
        </View>
        <LedgerCard />
        {tab === "passive" ? (
          <PassiveInvoices />
        ) : (
        <>
        <View style={styles.summary} testID="fatture-summary">
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Emesso</Text>
            <Text style={[styles.summaryValue, { color: colors.onSurface }]}>{eur(summary.emesso)}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Da incassare</Text>
            <Text style={[styles.summaryValue, { color: colors.warning }]}>{eur(summary.da_incassare)}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Scadute</Text>
            <Text style={[styles.summaryValue, { color: colors.error }]}>
              {summary.scaduteCount ? `${summary.scaduteCount} · ${eur(summary.scaduteAmount)}` : "0"}
            </Text>
          </View>
        </View>
        <View style={styles.searchWrap}>
          <Input testID="fatture-search-input" placeholder="Cerca numero o cliente…" value={search} onChangeText={setSearch} returnKeyType="search" clearButtonMode="while-editing" />
        </View>
        <ChipRow testID="fatture-filter-chips">
          {FILTERS.map((f) => (
            <Chip key={f.value} label={f.label} selected={filter === f.value} onPress={() => setFilter(f.value)} testID={`fatture-filter-${f.value}`} />
          ))}
        </ChipRow>

        {q.isLoading ? (
          <LoadingView />
        ) : q.isError ? (
          <ErrorBanner message="Errore caricamento fatture" onRetry={() => q.refetch()} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 130 + insets.bottom }}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
            renderItem={({ item }) => <InvoiceCard invoice={item} onPress={() => router.push(`/fattura/${item.id}`)} />}
            ListEmptyComponent={
              <EmptyState
                icon="file-document-outline"
                title="Nessuna fattura emessa"
                message={search || filter !== "tutte" ? "Nessun risultato per i filtri attivi" : "Emetti la prima fattura a un cliente"}
                actionLabel={search || filter !== "tutte" ? undefined : "Emetti fattura"}
                onAction={search || filter !== "tutte" ? undefined : () => router.push("/fattura/nuova")}
                testID="fatture-empty"
              />
            }
          />
        )}

        <FAB label="Emetti fattura" icon="plus" onPress={() => router.push("/fattura/nuova")} bottom={insets.bottom + 16} testID="nuova-fattura-fab" />
        </>
        )}
      </View>
    </Protected>
  );
}

function InvoiceCard({ invoice, onPress }: { invoice: Invoice; onPress: () => void }) {
  const styles = useStyles();
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });
  const giorni = daysUntil(invoice.due_date);
  const remaining = Math.max(invoice.amount - invoice.paid_amount, 0);
  const tone = invoice.status === "pagata" ? "success" : invoice.status === "scaduta" ? "error" : "warning";
  return (
    <View style={styles.card} testID={`invoice-card-wrap-${invoice.id}`}>
      <Pressable onPress={onPress} style={({ pressed }) => [{ gap: spacing.sm }, pressed && { opacity: 0.85 }]} accessibilityRole="button" testID={`invoice-card-${invoice.id}`}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.number}>{invoice.number}</Text>
            <Text style={styles.customer}>{invoice.customer_name}</Text>
            <Text style={styles.sub}>
              Emissione {fmtDate(invoice.issue_date)} · Scadenza {fmtDate(invoice.due_date)}
            </Text>
          </View>
          <View style={styles.rightCol}>
            <Badge label={INVOICE_STATUS_LABELS[invoice.status] ?? String(invoice.status)} tone={tone} testID={`invoice-status-${invoice.id}`} />
            <Text style={styles.amount}>{eur(invoice.amount)}</Text>
          </View>
        </View>
        {invoice.status !== "pagata" ? (
          <View style={styles.barRow}>
            <MiniBar ratio={invoice.amount > 0 ? invoice.paid_amount / invoice.amount : 0} tone="success" />
            <Text style={styles.minLabel}>{invoice.paid_amount > 0 ? `Saldo ${eur(remaining)}` : giorni !== null ? giorniLabel(giorni) : "In attesa"}</Text>
          </View>
        ) : null}
      </Pressable>
      {invoice.status === "scaduta" && invoice.customer_phone ? (
        <View style={styles.reminderRow}>
          <Text style={styles.sub}>Sollecita il cliente</Text>
          <IconButton icon="whatsapp" onPress={() => sendPaymentReminder(invoice, invoice.customer_phone!, settings)} tone="danger" testID={`invoice-whatsapp-${invoice.id}`} />
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  tabs: { flexDirection: "row", marginHorizontal: spacing.lg, marginBottom: spacing.sm, backgroundColor: colors.surfaceTertiary, borderRadius: radius.pill, padding: 4, gap: 4 },
  tab: { flex: 1, minHeight: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  tabText: { fontSize: fontSizes.sm, fontWeight: "700" },
  summary: {
    flexDirection: "row",
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  summaryItem: { flex: 1, gap: 2 },
  summaryLabel: { color: colors.muted, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.5, fontWeight: "700" },
  summaryValue: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  searchWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  card: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: spacing.lg, gap: spacing.sm },
  rowBetween: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  number: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  customer: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  rightCol: { alignItems: "flex-end", gap: 6 },
  amount: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  barRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  minLabel: { color: colors.muted, fontSize: fontSizes.sm },
  reminderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: colors.divider, marginTop: spacing.xs },
}));
