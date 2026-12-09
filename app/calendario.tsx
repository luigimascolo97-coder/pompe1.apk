import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { addDaysStr, eur, JOB_STATUS_LABELS, todayStr, WORK_TYPE_LABELS } from "@/src/lib/format";
import type { Job } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { Badge, ErrorBanner, Header, IconButton, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";
import { jobTotal } from "@/src/components/job-extras";

const GIORNI = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
const MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

function mondayOf(s: string): string {
  const d = new Date(`${s}T00:00:00`);
  const dow = (d.getDay() + 6) % 7; // 0 = lunedì
  return addDaysStr(s, -dow);
}

function dayNum(s: string): string {
  return String(new Date(`${s}T00:00:00`).getDate());
}

function weekLabel(start: string): string {
  const a = new Date(`${start}T00:00:00`);
  const b = new Date(`${addDaysStr(start, 6)}T00:00:00`);
  return `${a.getDate()} ${MESI[a.getMonth()]} – ${b.getDate()} ${MESI[b.getMonth()]} ${b.getFullYear()}`;
}

interface CalEvent {
  id: string;
  kind: "spesa" | "mezzo" | "tagliando" | "ritiro";
  date: string;
  title: string;
  subtitle: string;
  amount?: number;
  done: boolean;
  ref_id: string | null;
}
type Colors = ReturnType<typeof useTheme>["colors"];
const EVENT_ICON: Record<CalEvent["kind"], "cash-clock" | "car-clock" | "wrench-clock" | "oil"> = { spesa: "cash-clock", mezzo: "car-clock", tagliando: "wrench-clock", ritiro: "oil" };
const EVENT_COLOR: Record<CalEvent["kind"], (c: Colors) => string> = { spesa: (c) => c.warning, mezzo: (c) => c.info, tagliando: (c) => c.error, ritiro: (c) => c.brandPrimary };

const STATUS_TONES: Record<string, "neutral" | "info" | "warning" | "success" | "brand"> = {
  da_fare: "neutral",
  in_corso: "info",
  collaudo: "warning",
  completato: "success",
  consegnato: "brand",
};

export default function CalendarioScreen() {
  return (
    <Protected>
      <Calendario />
    </Protected>
  );
}

function Calendario() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = todayStr();
  const [weekStart, setWeekStart] = useState(mondayOf(today));

  const q = useQuery({ queryKey: ["jobs"], queryFn: () => api.get<Job[]>("/api/jobs") });
  const ev = useQuery({
    queryKey: ["calendar-events", weekStart],
    queryFn: () => api.get<CalEvent[]>(`/api/calendar/events?start=${weekStart}&end=${addDaysStr(weekStart, 6)}`),
  });

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysStr(weekStart, i)), [weekStart]);
  const eventsByDay = useMemo(() => {
    const map: Record<string, CalEvent[]> = {};
    for (const e of ev.data ?? []) (map[e.date] ??= []).push(e);
    return map;
  }, [ev.data]);
  const openEvent = (e: CalEvent) => {
    if (e.kind === "spesa") router.push("/spese");
    else if (e.kind === "ritiro") router.push("/rifiuti");
    else if (e.ref_id) router.push(`/veicolo/${e.ref_id}`);
  };
  const byDay = useMemo(() => {
    const map: Record<string, Job[]> = {};
    for (const j of q.data ?? []) {
      if (j.scheduled_date && days.includes(j.scheduled_date)) (map[j.scheduled_date] ??= []).push(j);
    }
    return map;
  }, [q.data, days]);
  const weekCount = days.reduce((acc, d) => acc + (byDay[d]?.length ?? 0), 0);
  const weekValue = days.reduce((acc, d) => acc + (byDay[d] ?? []).reduce((a, j) => a + jobTotal(j), 0), 0);
  const unscheduled = (q.data ?? []).filter((j) => !j.scheduled_date && ["da_fare", "in_corso", "collaudo"].includes(j.status)).length;

  return (
    <Screen testID="calendario-screen">
      <Header title="Calendario" subtitle={`${weekCount} lavori · ${eur(weekValue)} in settimana`} onBack={() => safeBack(router)} />

      <View style={styles.weekNav}>
        <IconButton icon="chevron-left" onPress={() => setWeekStart(addDaysStr(weekStart, -7))} testID="calendario-prev-week" tone="brand" />
        <Pressable onPress={() => setWeekStart(mondayOf(today))} style={styles.weekLabelWrap} testID="calendario-today-button" accessibilityRole="button">
          <Text style={styles.weekLabel} testID="calendario-week-label">
            {weekLabel(weekStart)}
          </Text>
          <Text style={styles.todayHint}>Tocca per tornare a oggi</Text>
        </Pressable>
        <IconButton icon="chevron-right" onPress={() => setWeekStart(addDaysStr(weekStart, 7))} testID="calendario-next-week" tone="brand" />
      </View>

      {/* Striscia settimanale: carico di lavoro per giorno */}
      <View style={styles.strip} testID="calendario-strip">
        {days.map((d, i) => {
          const count = byDay[d]?.length ?? 0;
          const isToday = d === today;
          return (
            <View key={d} style={[styles.stripDay, isToday && { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary }]} testID={`calendario-strip-${d}`}>
              <Text style={[styles.stripName, isToday && { color: colors.onBrandPrimary }]}>{GIORNI[i]}</Text>
              <Text style={[styles.stripNum, isToday && { color: colors.onBrandPrimary }]}>{dayNum(d)}</Text>
              <Text style={[styles.stripCount, { color: isToday ? colors.onBrandPrimary : count ? colors.brandPrimary : colors.muted }]}>{count ? `${count}` : "·"}</Text>
              {eventsByDay[d]?.some((e) => !e.done) ? <View style={[styles.eventDot, { backgroundColor: isToday ? colors.onBrandPrimary : colors.warning }]} testID={`calendario-dot-${d}`} /> : null}
            </View>
          );
        })}
      </View>

      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Errore caricamento lavori" onRetry={() => q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + 32, gap: spacing.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); ev.refetch(); }} tintColor={colors.brandPrimary} />}
        >
          {unscheduled > 0 ? (
            <Pressable onPress={() => router.push("/lavori")} style={styles.unscheduled} testID="calendario-unscheduled" accessibilityRole="button">
              <MaterialCommunityIcons name="calendar-clock" size={20} color={colors.warning} />
              <Text style={styles.unscheduledText}>{unscheduled} lavori attivi senza data</Text>
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
            </Pressable>
          ) : null}

          {days.map((d, i) => {
            const jobs = byDay[d] ?? [];
            const events = eventsByDay[d] ?? [];
            const isToday = d === today;
            return (
              <View key={d} style={styles.day} testID={`calendario-day-${d}`}>
                <View style={styles.dayHeader}>
                  <Text style={[styles.dayTitle, isToday && { color: colors.brandPrimary }]}>
                    {GIORNI[i]} {dayNum(d)}
                    {isToday ? " · Oggi" : ""}
                  </Text>
                  <IconButton icon="plus" onPress={() => router.push(`/lavoro/nuova?date=${d}`)} testID={`calendario-add-${d}`} tone="brand" />
                </View>
                {events.map((e) => (
                  <Pressable
                    key={e.id}
                    onPress={() => openEvent(e)}
                    style={({ pressed }) => [styles.event, { borderLeftColor: e.done ? colors.success : EVENT_COLOR[e.kind](colors) }, pressed && { opacity: 0.85 }]}
                    testID={`calendario-event-${e.id}`}
                    accessibilityRole="button"
                  >
                    <MaterialCommunityIcons name={EVENT_ICON[e.kind]} size={20} color={e.done ? colors.success : EVENT_COLOR[e.kind](colors)} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.jobTitle, e.done && { color: colors.muted, textDecorationLine: "line-through" }]} numberOfLines={1}>
                        {e.title}
                      </Text>
                      {e.subtitle ? (
                        <Text style={styles.jobSub} numberOfLines={1}>
                          {e.subtitle}
                        </Text>
                      ) : null}
                    </View>
                    {e.kind === "spesa" ? <Text style={styles.eventAmount}>{e.done ? "Pagata" : e.amount ? eur(e.amount) : ""}</Text> : null}
                  </Pressable>
                ))}
                {jobs.length === 0 ? (
                  events.length ? null : <Text style={styles.empty}>Nessun lavoro</Text>
                ) : (
                  jobs.map((j) => (
                    <Pressable
                      key={j.id}
                      onPress={() => router.push(`/lavoro/${j.id}`)}
                      style={({ pressed }) => [styles.job, j.priority === "urgente" && { borderLeftColor: colors.error }, pressed && { opacity: 0.85 }]}
                      testID={`calendario-job-${j.id}`}
                      accessibilityRole="button"
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.jobTitle} numberOfLines={1}>
                          {j.customer_name}
                        </Text>
                        <Text style={styles.jobSub} numberOfLines={1}>
                          {WORK_TYPE_LABELS[j.work_type] ?? j.work_type}
                          {j.vehicle ? ` · ${j.vehicle}` : ""}
                          {j.plate ? ` · ${j.plate}` : ""}
                        </Text>
                      </View>
                      <Badge label={JOB_STATUS_LABELS[j.status] ?? String(j.status)} tone={STATUS_TONES[j.status] ?? "neutral"} />
                    </Pressable>
                  ))
                )}
              </View>
            );
          })}
        </ScrollView>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  weekNav: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.sm },
  weekLabelWrap: { flex: 1, alignItems: "center", minHeight: 44, justifyContent: "center" },
  weekLabel: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, textTransform: "uppercase" },
  todayHint: { color: colors.muted, fontSize: 10 },
  strip: { flexDirection: "row", gap: 6, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  stripDay: { flex: 1, alignItems: "center", paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  stripName: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  stripNum: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl },
  stripCount: { fontSize: fontSizes.sm, fontWeight: "700" },
  unscheduled: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  unscheduledText: { flex: 1, color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  day: { gap: spacing.sm },
  dayHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.divider },
  dayTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, textTransform: "uppercase" },
  empty: { color: colors.muted, fontSize: fontSizes.sm, paddingBottom: spacing.xs },
  job: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    borderLeftColor: colors.brandPrimary,
    padding: spacing.md,
  },
  event: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, padding: spacing.sm },
  eventAmount: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.base },
  eventDot: { width: 6, height: 6, borderRadius: 3, marginTop: 2 },
  jobTitle: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  jobSub: { color: colors.muted, fontSize: fontSizes.sm },
}));
