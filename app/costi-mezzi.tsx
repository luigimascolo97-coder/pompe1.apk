import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import type { CostSummary } from "@/src/components/vehicle-costs";
import { Card, Chip, ChipRow, EmptyState, ErrorBanner, Header, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

export default function CostiMezziRoute() {
  return (
    <Protected>
      <CostiMezzi />
    </Protected>
  );
}

function CostiMezzi() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [year, setYear] = useState(new Date().getFullYear());
  const q = useQuery({
    queryKey: ["fleet-costs", year],
    queryFn: () => api.get<{ year: number; total: number; vehicles: CostSummary[]; years: number[] }>(`/api/vehicles/costs?year=${year}`),
  });

  return (
    <Screen testID="costi-mezzi-screen">
      <Header title={`Costi mezzi ${year}`} subtitle={q.data ? `Totale flotta: ${eur(q.data.total)}` : "Quanto costa davvero ogni mezzo"} onBack={() => safeBack(router)} />
      <ChipRow testID="costi-mezzi-years">
        {(q.data?.years ?? [year]).map((y) => (
          <Chip key={y} label={String(y)} selected={y === year} onPress={() => setYear(y)} testID={`costi-mezzi-year-${y}`} />
        ))}
      </ChipRow>
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile caricare i costi" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={q.data?.vehicles ?? []}
          keyExtractor={(v) => v.vehicle_id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => (
            <Card onPress={() => router.push(`/veicolo/${item.vehicle_id}`)} style={{ gap: spacing.sm }} testID={`costi-mezzo-${item.vehicle_id}`}>
              <View style={styles.head}>
                <MaterialCommunityIcons name="van-utility" size={24} color={colors.brandPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.sub}>
                    {[item.plate, item.km_driven ? `${Math.round(item.km_driven).toLocaleString("it-IT")} km` : "", item.cost_per_km ? `${eur(item.cost_per_km)}/km` : ""].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <Text style={styles.total}>{eur(item.total)}</Text>
              </View>
              {item.by_kind.length ? (
                <Text style={styles.sub}>{item.by_kind.map((k) => `${k.label} ${eur(k.total)}`).join(" · ")}</Text>
              ) : (
                <Text style={styles.sub}>Nessun costo registrato nel {year}</Text>
              )}
            </Card>
          )}
          ListEmptyComponent={<EmptyState icon="van-utility" title="Nessun mezzo" message="Aggiungi i mezzi aziendali dalla Flotta" testID="costi-mezzi-empty" />}
        />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  total: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.xl },
}));
