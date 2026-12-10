// Storico rifornimenti del furgone: spesa, litri, prezzo al litro e consumo tra un pieno e l'altro.

import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, fmtDate } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import { Card, EmptyState, ErrorBanner, FAB, Header, IconButton, LoadingView } from "@/src/components/ui";
import { FuelSheet, type FuelEntry } from "@/src/components/fuel-sheet";
import { makeStyles, spacing, fonts, fontSizes } from "@/src/theme";

interface CostRow extends FuelEntry {
  kind: string;
}
interface Costs {
  name: string;
  items: CostRow[];
}

export default function GasolioRoute() {
  return (
    <Protected>
      <Gasolio />
    </Protected>
  );
}

function Gasolio() {
  const styles = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [year, setYear] = useState(new Date().getFullYear());
  const [sheet, setSheet] = useState(false);
  const [editing, setEditing] = useState<CostRow | null>(null);
  const ppl = (r: CostRow) => r.price_per_liter ?? (r.liters ? r.amount / r.liters : null);
  const q = useQuery({ queryKey: ["fuel", id, year], queryFn: () => api.get<Costs>(`/api/vehicles/${id}/costs?year=${year}`) });
  const rows = (q.data?.items ?? []).filter((r) => r.kind === "carburante").sort((a, b) => b.date.localeCompare(a.date) || (b.km ?? 0) - (a.km ?? 0));
  const tot = rows.reduce((a, r) => a + r.amount, 0);
  const liters = rows.reduce((a, r) => a + (r.liters ?? 0), 0);
  const spentWithLiters = rows.filter((r) => r.liters).reduce((a, r) => a + r.amount, 0); // media solo sui pieni con i litri
  const withKm = rows.filter((r) => r.km);
  const kmDriven = withKm.length > 1 ? (withKm[0].km ?? 0) - (withKm[withKm.length - 1].km ?? 0) : 0;
  const litersBetween = withKm.slice(0, -1).reduce((a, r) => a + (r.liters ?? 0), 0);

  return (
    <View style={styles.screen} testID="gasolio-screen">
      <Header
        title="Gasolio furgone"
        subtitle={`${q.data?.name ?? ""} · ${year}`}
        onBack={() => safeBack(router)}
        right={
          <View style={{ flexDirection: "row" }}>
            <IconButton icon="chevron-left" onPress={() => setYear(year - 1)} testID="gasolio-prev-year" />
            <IconButton icon="chevron-right" onPress={() => setYear(year + 1)} testID="gasolio-next-year" />
          </View>
        }
      />
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile caricare i rifornimenti" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 120 + insets.bottom }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
          ListHeaderComponent={
            <Card style={styles.summary} testID="gasolio-summary">
              <Stat label="Speso" value={eur(tot)} />
              <Stat label="Litri" value={liters ? `${Math.round(liters)} l` : "—"} />
              <Stat label="Media €/l" value={liters ? `${(spentWithLiters / liters).toFixed(3).replace(".", ",")} €` : "—"} />
              <Stat label="Km/l" value={kmDriven > 0 && litersBetween > 0 ? (kmDriven / litersBetween).toFixed(1) : "—"} />
            </Card>
          }
          renderItem={({ item }) => (
            <Card testID={`gasolio-row-${item.id}`} onPress={() => setEditing(item)}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{fmtDate(item.date)}</Text>
                  <Text style={styles.sub}>
                    {[item.liters ? `${item.liters} l` : null, ppl(item) ? `${ppl(item)!.toFixed(3).replace(".", ",")} €/l` : null, item.km ? `${item.km.toLocaleString("it-IT")} km` : null, item.notes || null]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </Text>
                </View>
                <Text style={styles.amount}>{eur(item.amount)}</Text>
              </View>
            </Card>
          )}
          ListEmptyComponent={<EmptyState icon="gas-station-outline" title="Nessun rifornimento" message="Segna il primo pieno del furgone" testID="gasolio-empty" />}
        />
      )}
      <FAB label="Rifornimento" icon="gas-station" onPress={() => setSheet(true)} bottom={insets.bottom + 16} testID="gasolio-add-fab" />
      <FuelSheet vehicleId={id} visible={sheet || !!editing} entry={editing} onClose={() => { setSheet(false); setEditing(null); }} onHistory={() => setSheet(false)} />
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  summary: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.sm },
  statLabel: { color: c.muted, fontSize: 10, textTransform: "uppercase", fontWeight: "700" },
  statValue: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg, color: c.onSurface },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  amount: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg, color: c.onSurface },
}));
