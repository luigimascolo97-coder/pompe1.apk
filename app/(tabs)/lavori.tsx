import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Platform, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, fmtDate, JOB_STATUS_LABELS, WORK_TYPE_LABELS } from "@/src/lib/format";
import type { Job } from "@/src/lib/types";
import { VoiceFab } from "@/src/components/voice-fab";
import { usesNativeTabs } from "@/src/navigation";
import { SyncBanner } from "@/src/components/sync-banner";
import { useToast } from "@/src/components/toast";
import { Badge, Chip, ChipRow, EmptyState, ErrorBanner, FAB, Header, IconButton, Input, LoadingView } from "@/src/components/ui";
import { openDrawer } from "@/src/components/app-drawer";
import { jobDue, PAY_STATE } from "@/src/components/job-payments";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

// sul web un pulsante dentro la scheda (anch'essa pulsante) genera <button> annidati
const INNER_ROLE = Platform.OS === "web" ? undefined : ("button" as const);

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "tutti", label: "Tutti" },
  { value: "da_fare", label: "Da fare" },
  { value: "in_corso", label: "In corso" },
  { value: "in_sospeso", label: "In sospeso" },
  { value: "collaudo", label: "Collaudo" },
  { value: "completato", label: "Completati" },
  { value: "consegnato", label: "Consegnati" },
];

// priorità rapida in lista: Urgente / Media / Bassa ("alta" delle versioni precedenti resta valida)
const PRIORITIES = [
  { value: "urgente", label: "Urgente", tone: "error" as const },
  { value: "normale", label: "Media", tone: "neutral" as const },
  { value: "bassa", label: "Bassa", tone: "info" as const },
];
const PRIO_RANK: Record<string, number> = { urgente: 0, alta: 1, normale: 2, bassa: 3 };
const prioOf = (p?: string) => PRIORITIES.find((x) => x.value === p) ?? (p === "alta" ? { value: "alta", label: "Alta", tone: "warning" as const } : PRIORITIES[1]);

const STATUS_TONES: Record<string, "neutral" | "info" | "warning" | "success" | "brand"> = {
  da_fare: "neutral",
  in_corso: "info",
  in_sospeso: "warning",
  collaudo: "warning",
  completato: "success",
  consegnato: "brand",
};

export default function LavoriScreen() {
  return (
    <Protected>
      <Lavori />
    </Protected>
  );
}

function Lavori() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;

  const [status, setStatus] = useState("tutti");
  const [search, setSearch] = useState("");
  const [urgentFirst, setUrgentFirst] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  // promemoria "Da fatturare" / "Non da fatturare" (nessuna fattura viene emessa)
  const setInvoiceFlag = async (job: Job, to_invoice: boolean) => {
    qc.setQueryData<Job[]>(["jobs"], (old) => (old ?? []).map((j) => (j.id === job.id ? { ...j, to_invoice } : j)));
    try {
      await api.patch(`/api/jobs/${job.id}`, { to_invoice });
      toast.show(to_invoice ? "Segnato da fatturare" : "Segnato non da fatturare");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Non salvato", "error");
    }
    void qc.invalidateQueries({ queryKey: ["jobs"] });
  };
  // salva subito la priorità senza aprire la scheda (aggiornamento immediato in lista)
  const setPriority = async (job: Job, priority: string) => {
    qc.setQueryData<Job[]>(["jobs"], (old) => (old ?? []).map((j) => (j.id === job.id ? { ...j, priority } : j)));
    try {
      await api.patch(`/api/jobs/${job.id}`, { priority });
      toast.show(`Priorità: ${prioOf(priority).label}`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Priorità non salvata", "error");
    }
    void qc.invalidateQueries({ queryKey: ["jobs"] });
  };

  const q = useQuery({ queryKey: ["jobs"], queryFn: () => api.get<Job[]>("/api/jobs") });

  const filtered = useMemo(() => {
    let list = q.data ?? [];
    if (status !== "tutti") list = list.filter((j) => j.status === status);
    const s = search.trim().toLowerCase();
    if (s) {
      list = list.filter((j) => [j.customer_name, j.vehicle, j.plate, j.description].some((f) => (f ?? "").toLowerCase().includes(s)));
    }
    if (urgentFirst) list = [...list].sort((a, b) => (PRIO_RANK[a.priority] ?? 2) - (PRIO_RANK[b.priority] ?? 2));
    return list;
  }, [q.data, status, search, urgentFirst]);

  const activeCount = (q.data ?? []).filter((j) => ["da_fare", "in_corso", "in_sospeso", "collaudo"].includes(j.status)).length;

  return (
    <Protected>
      <View style={styles.screen} testID="lavori-screen">
        <Header
          onMenu={openDrawer}
          title="Lavori"
          subtitle={`${activeCount} attivi · ${q.data?.length ?? 0} totali`}
          right={
            <View style={{ flexDirection: "row" }}>
              <IconButton icon="car-wrench" onPress={() => router.push("/storico-guasti")} testID="lavori-guasti-button" />
              <IconButton icon="calendar-month-outline" onPress={() => router.push("/calendario")} testID="lavori-calendario-button" tone="brand" />
            </View>
          }
        />
        <View style={styles.searchWrap}>
          <Input
            testID="lavori-search-input"
            placeholder="Cerca cliente, targa, veicolo…"
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
        <ChipRow testID="lavori-filter-chips">
          <Chip label="Urgenti prima" selected={urgentFirst} onPress={() => setUrgentFirst((v) => !v)} testID="lavori-sort-urgent" />
          {STATUS_FILTERS.map((f) => (
            <Chip key={f.value} label={f.label} selected={status === f.value} onPress={() => setStatus(f.value)} testID={`lavori-filter-${f.value}`} />
          ))}
        </ChipRow>

        {q.isLoading ? (
          <LoadingView />
        ) : q.isError ? (
          <ErrorBanner message="Errore di caricamento ordini" onRetry={() => q.refetch()} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 130 + bottomChrome }}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
            renderItem={({ item }) => <JobCard job={item} onPress={() => router.push(`/lavoro/${item.id}`)} onPriority={(p) => void setPriority(item, p)} onInvoiceFlag={(v) => void setInvoiceFlag(item, v)} />}
            ListHeaderComponent={<SyncBanner />}
            ListEmptyComponent={
              <EmptyState
                icon="wrench-outline"
                title="Nessun ordine di riparazione attivo"
                message={search || status !== "tutti" ? "Nessun risultato per i filtri attivi" : "Crea il primo ordine per un cliente"}
                actionLabel={search || status !== "tutti" ? undefined : "Nuovo ordine"}
                onAction={search || status !== "tutti" ? undefined : () => router.push("/lavoro/nuova")}
                testID="lavori-empty"
              />
            }
          />
        )}

        <FAB label="Nuovo lavoro" icon="plus" onPress={() => router.push("/lavoro/nuova")} bottom={bottomChrome + 16} testID="nuovo-lavoro-fab" />

        <VoiceFab bottom={bottomChrome + 16} />
      </View>
    </Protected>
  );
}

export function JobCard({ job, onPress, onPriority, onInvoiceFlag }: { job: Job; onPress: () => void; onPriority?: (p: string) => void; onInvoiceFlag?: (v: boolean) => void }) {
  const styles = useStyles();
  const [picking, setPicking] = useState(false);
  const prio = prioOf(job.priority);
  return (
    <Pressable
      testID={`job-card-${job.id}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.rowBetween}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.rowLeft}>
            {onPriority ? (
              <Pressable onPress={() => setPicking((v) => !v)} hitSlop={10} accessibilityRole={INNER_ROLE} accessibilityLabel={`Priorità ${prio.label}, tocca per cambiare`} testID={`job-priority-${job.id}`}>
                <Badge label={`${prio.label} ▾`} tone={prio.tone} />
              </Pressable>
            ) : job.priority === "urgente" ? <Badge label="URGENTE" tone="error" /> : job.priority === "alta" ? <Badge label="ALTA" tone="warning" /> : null}
            {(job as Job & { pending?: boolean }).pending ? <Badge label="Da inviare" tone="warning" testID={`job-pending-${job.id}`} /> : null}
            <Text style={styles.customer}>{job.customer_name}</Text>
          </View>
          <Text style={styles.sub}>{[job.vehicle, job.plate].filter(Boolean).join(" · ") || "Veicolo non indicato"}</Text>
          <Text style={styles.sub}>
            {WORK_TYPE_LABELS[job.work_type] ?? job.work_type}
            {job.scheduled_date ? ` · ${fmtDate(job.scheduled_date)}` : ""}
          </Text>
        </View>
        <View style={styles.rightCol}>
          <Badge label={JOB_STATUS_LABELS[job.status] ?? String(job.status)} tone={STATUS_TONES[job.status] ?? "neutral"} testID={`job-status-${job.id}`} />
          {job.price > 0 ? <Text style={styles.price}>{eur(job.price)}</Text> : null}
          {job.price > 0 ? <Badge label={PAY_STATE[jobDue(job).state as keyof typeof PAY_STATE].label} tone={PAY_STATE[jobDue(job).state as keyof typeof PAY_STATE].tone} testID={`job-pay-${job.id}`} /> : null}
          {onInvoiceFlag ? (
            <Pressable onPress={() => onInvoiceFlag(!job.to_invoice)} hitSlop={14} style={{ minHeight: 32, justifyContent: "center" }} accessibilityRole={INNER_ROLE} testID={`job-invoice-${job.id}`}>
              <Badge label={job.to_invoice ? "Da fatturare" : job.to_invoice === false ? "Non da fatturare" : "Fattura? ▾"} tone={job.to_invoice ? "warning" : "neutral"} />
            </Pressable>
          ) : null}
        </View>
      </View>
      {picking && onPriority ? (
        <View style={styles.prioRow} testID={`job-priority-picker-${job.id}`}>
          {PRIORITIES.map((p) => (
            <Chip key={p.value} label={p.label} selected={(job.priority || "normale") === p.value} onPress={() => { setPicking(false); if (p.value !== job.priority) onPriority(p.value); }} testID={`job-priority-${p.value}-${job.id}`} />
          ))}
        </View>
      ) : null}
      {job.description ? <Text style={styles.desc} numberOfLines={1}>{job.description}</Text> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  searchWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  card: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  customer: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  desc: { color: colors.onSurfaceSecondary, fontSize: fontSizes.sm, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.sm },
  rightCol: { alignItems: "flex-end", gap: 6 },
  prioRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  price: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
}));
