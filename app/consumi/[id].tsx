import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import type { Settings, Vehicle } from "@/src/lib/types";
import { shareUsagePdf, usageHtml } from "@/src/lib/usage-pdf";
import { useToast } from "@/src/components/toast";
import { Card, EmptyState, ErrorBanner, Header, IconButton, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

interface Usage {
  month: string;
  pieces: number;
  value: number;
  jobs: number;
  groups: { job_id: string | null; label: string; pieces: number; value: number; items: { name: string; code: string; quantity: number; value: number }[] }[];
}

const MONTHS = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];

function shift(month: string, d: number): string {
  const [y, m] = month.split("-").map(Number);
  const dt = new Date(y, m - 1 + d, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

export default function ConsumiRoute() {
  return (
    <Protected>
      <Consumi />
    </Protected>
  );
}

function Consumi() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = new Date();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [month, setMonth] = useState(current);
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });

  const vehicleQ = useQuery({ queryKey: ["vehicle", id], queryFn: () => api.get<Vehicle>(`/api/vehicles/${id}`) });
  const q = useQuery({ queryKey: ["van-usage", id, month], queryFn: () => api.get<Usage>(`/api/vans/${id}/usage?month=${month}`) });
  const [y, m] = month.split("-").map(Number);
  const d = q.data;

  const exportPdf = async () => {
    if (!d) return;
    setExporting(true);
    try {
      const label = `${MONTHS[m - 1]} ${y}`;
      await shareUsagePdf(usageHtml(d, label, vehicleQ.data?.name ?? "Furgone", settingsQ.data), `Consumi furgone ${label}`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "PDF non generato", "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen testID="consumi-screen">
      <Header
        title="Consumi furgone"
        subtitle={vehicleQ.data?.name ?? "Furgone"}
        onBack={() => safeBack(router)}
        right={
          exporting ? (
            <ActivityIndicator color={colors.brandPrimary} testID="consumi-pdf-loading" />
          ) : (
            <IconButton icon="file-pdf-box" tone="brand" onPress={exportPdf} testID="consumi-pdf-button" />
          )
        }
      />
      <View style={styles.monthRow}>
        <IconButton icon="chevron-left" onPress={() => setMonth(shift(month, -1))} testID="consumi-prev-month" />
        <Text style={styles.month} testID="consumi-month">
          {MONTHS[m - 1]} {y}
        </Text>
        {month < current ? <IconButton icon="chevron-right" onPress={() => setMonth(shift(month, 1))} testID="consumi-next-month" /> : <View style={{ width: 44 }} />}
      </View>
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError || !d ? (
        <ErrorBanner message="Impossibile caricare i consumi" onRetry={() => q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
        >
          <View style={styles.kpis}>
            <Kpi label="Valore usato" value={eur(d.value)} testID="consumi-value" />
            <Kpi label="Pezzi" value={String(d.pieces)} testID="consumi-pieces" />
            <Kpi label="Lavori" value={String(d.jobs)} testID="consumi-jobs" />
          </View>
          {d.groups.length === 0 ? (
            <EmptyState icon="chart-box-outline" title="Nessun consumo" message="In questo mese non sono stati usati pezzi del furgone" testID="consumi-empty" />
          ) : (
            d.groups.map((g) => (
              <Card key={g.job_id ?? g.label} onPress={g.job_id ? () => router.push(`/lavoro/${g.job_id}`) : undefined} testID={`consumi-group-${g.job_id ?? "manuale"}`}>
                <View style={styles.groupHead}>
                  <MaterialCommunityIcons name={g.job_id ? "wrench-outline" : "hand-back-left-outline"} size={22} color={colors.brandPrimary} />
                  <Text style={styles.groupTitle} numberOfLines={2}>
                    {g.label}
                  </Text>
                  <Text style={styles.groupValue}>
                    {g.pieces} pz · {eur(g.value)}
                  </Text>
                </View>
                {g.items.map((i) => (
                  <View key={i.name + i.code} style={styles.item}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {i.quantity} × {i.name}
                    </Text>
                    <Text style={styles.sub}>{eur(i.value)}</Text>
                  </View>
                ))}
              </Card>
            ))
          )}
          <Text style={styles.sub}>Valori calcolati al prezzo di vendita dei pezzi. I resi dai lavori vengono sottratti.</Text>
        </ScrollView>
      )}
    </Screen>
  );
}

function Kpi({ label, value, testID }: { label: string; value: string; testID: string }) {
  const styles = useStyles();
  return (
    <View style={styles.kpi}>
      <Text style={styles.kpiValue} testID={testID} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.sub}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg },
  month: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  kpis: { flexDirection: "row", gap: spacing.sm },
  kpi: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: spacing.md, gap: 2 },
  kpiValue: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 24 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  groupTitle: { flex: 1, color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  groupValue: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  item: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingLeft: 30 },
  itemName: { flex: 1, color: colors.onSurfaceSecondary, fontSize: fontSizes.sm },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
}));
