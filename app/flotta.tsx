import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { daysUntil, fmtDate, giorniTone, giorniLabel, RENEWAL_LABELS } from "@/src/lib/format";
import type { Vehicle } from "@/src/lib/types";
import { Badge, Button, Card, EmptyState, ErrorBanner, FAB, Header, LoadingView, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

const DEADLINE_ICON: Record<string, string> = { assicurazione: "shield-car", bollo: "receipt", revisione: "car-wrench", manutenzione: "wrench-outline" };

export default function FlottaScreen() {
  return (
    <Protected>
      <Flotta />
    </Protected>
  );
}

function Flotta() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const q = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });

  const alertCount = (q.data ?? []).filter((v) => v.alert).length;

  return (
    <Protected>
      <View style={styles.screen} testID="flotta-screen">
        <Header title="Flotta" subtitle={`${q.data?.length ?? 0} veicoli aziendali · ${alertCount} in scadenza`} onBack={() => safeBack(router)} />
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
          <Button label="Costi per mezzo" icon="chart-box-outline" variant="secondary" size="sm" onPress={() => router.push("/costi-mezzi")} testID="flotta-costi-button" />
        </View>

        {q.isLoading ? (
          <LoadingView />
        ) : q.isError ? (
          <ErrorBanner message="Errore caricamento flotta" onRetry={() => q.refetch()} />
        ) : (
          <FlatList
            data={q.data ?? []}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 120 }}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
            renderItem={({ item }) => <VehicleCard vehicle={item} onPress={() => router.push(`/veicolo/${item.id}`)} />}
            ListEmptyComponent={
              <EmptyState
                icon="car"
                title="Nessun veicolo aziendale registrato"
                message="Aggiungi furgoni e auto dell'officina per tenere sotto controllo scadenze e rinnovi"
                actionLabel="Aggiungi veicolo"
                onAction={() => router.push("/veicolo/nuova")}
                testID="flotta-empty"
              />
            }
          />
        )}

        <FAB label="Aggiungi veicolo" icon="plus" onPress={() => router.push("/veicolo/nuova")} bottom={insets.bottom + 16} testID="nuovo-veicolo-fab" />
      </View>
    </Protected>
  );
}

function VehicleCard({ vehicle, onPress }: { vehicle: Vehicle; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const deadlines = vehicle.deadlines ?? [];
  return (
    <Card onPress={onPress} testID={`vehicle-card-${vehicle.id}`} style={styles.card}>
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <MaterialCommunityIcons name="car" size={20} color={colors.brandPrimary} />
            <Text style={styles.name}>{vehicle.name}</Text>
          </View>
          <Text style={styles.sub}>
            {[vehicle.brand, vehicle.model].filter(Boolean).join(" ") || "—"}
            {vehicle.plate ? ` · ${vehicle.plate}` : ""}
          </Text>
        </View>
        {vehicle.plate ? <Badge label={vehicle.plate} tone="neutral" testID={`vehicle-plate-${vehicle.id}`} /> : null}
      </View>
      <View style={styles.deadlines}>
        {deadlines.length === 0 ? (
          <Text style={styles.sub}>Nessuna scadenza registrata</Text>
        ) : (
          deadlines.map((d) => {
            const giorni = daysUntil(d.data);
            const tone = giorniTone(giorni);
            return (
              <View key={d.tipo} style={styles.deadlineRow}>
                <MaterialCommunityIcons name={(DEADLINE_ICON[d.tipo] ?? "car") as any} size={16} color={colors.muted} />
                <Text style={styles.deadlineLabel}>{RENEWAL_LABELS[d.tipo] ?? d.tipo}</Text>
                <Text style={styles.deadlineDate}>{fmtDate(d.data)}</Text>
                {giorni !== null && tone ? <Badge label={giorniLabel(giorni)} tone={tone} testID={`vehicle-deadline-${vehicle.id}-${d.tipo}`} /> : null}
              </View>
            );
          })
        )}
      </View>
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  card: { gap: spacing.md },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm, marginTop: 2 },
  deadlines: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.sm },
  deadlineRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  deadlineLabel: { color: colors.onSurfaceSecondary, fontSize: fontSizes.sm, fontWeight: "600", flex: 1 },
  deadlineDate: { color: colors.muted, fontSize: fontSizes.sm },
}));
