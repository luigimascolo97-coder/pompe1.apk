import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { safeBack } from "@/src/navigation";
import { Button, Chip, ChipRow, EmptyState, ErrorBanner, Header, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { OutWithEquivalents } from "@/src/components/out-equivalents";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface StockRow {
  part_id: string;
  name: string;
  code: string;
  quantity: number;
  min_stock: number;
  used: number;
  months: number;
  avg_month: number;
  suggested: number;
  changed: boolean;
}

export default function ScorteRoute() {
  return (
    <Protected>
      <Scorte />
    </Protected>
  );
}

function Scorte() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [months, setMonths] = useState(6);
  // voci escluse a mano dall'aggiornamento
  const [skipped, setSkipped] = useState<string[]>([]);

  const q = useQuery({ queryKey: ["insights-stock", months], queryFn: () => api.get<{ items: StockRow[] }>(`/api/insights/stock?months=${months}`) });
  const rows = q.data?.items ?? [];
  const changed = rows.filter((r) => r.changed);
  const selected = changed.filter((r) => !skipped.includes(r.part_id));

  const apply = useMutation({
    mutationFn: () => api.post<{ updated: number }>("/api/insights/stock/apply", { items: selected.map((r) => ({ part_id: r.part_id, min_stock: r.suggested })) }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["insights-stock"] });
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSkipped([]);
      toast.show(`Scorta minima aggiornata su ${r.updated} ${r.updated === 1 ? "ricambio" : "ricambi"}`);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const toggle = (id: string) => setSkipped((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Screen testID="scorte-screen">
      <Header title="Scorte intelligenti" subtitle="Scorta minima = consumo medio di un mese" onBack={() => safeBack(router)} />
      <ChipRow testID="scorte-months">
        {[3, 6, 12].map((m) => (
          <Chip key={m} label={`${m} mesi`} selected={months === m} onPress={() => setMonths(m)} testID={`scorte-months-${m}`} />
        ))}
      </ChipRow>
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile calcolare le scorte" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.part_id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 120 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          ListHeaderComponent={
            <>
            <OutWithEquivalents />
            <Text style={styles.hint}>
              Calcolato su lavori e scarichi di officina e furgoni, al netto dei resi. {changed.length ? `${changed.length} ricambi da aggiornare.` : "Le scorte sono già allineate ai consumi."}
            </Text>
            </>
          }
          renderItem={({ item }) => {
            const on = item.changed && !skipped.includes(item.part_id);
            const up = item.suggested > item.min_stock;
            return (
              <Pressable
                onPress={() => item.changed && toggle(item.part_id)}
                style={[styles.row, on && { borderColor: colors.brandPrimary }]}
                testID={`scorte-row-${item.part_id}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
              >
                {item.changed ? (
                  <MaterialCommunityIcons name={on ? "checkbox-marked" : "checkbox-blank-outline"} size={26} color={on ? colors.brandPrimary : colors.muted} />
                ) : (
                  <MaterialCommunityIcons name="check-circle-outline" size={26} color={colors.success} />
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.sub}>
                    {item.used > 0 ? `Usati ${item.used} in ${String(item.months).replace(".", ",")} ${item.months === 1 ? "mese" : "mesi"} · ${String(item.avg_month).replace(".", ",")}/mese` : "Nessun consumo nel periodo"} · giacenza {item.quantity}
                  </Text>
                </View>
                <View style={styles.values}>
                  <Text style={styles.old}>{item.min_stock}</Text>
                  {item.changed ? (
                    <>
                      <MaterialCommunityIcons name={up ? "arrow-up" : "arrow-down"} size={16} color={up ? colors.warning : colors.success} />
                      <Text style={styles.new}>{item.suggested}</Text>
                    </>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={<EmptyState icon="package-variant" title="Nessun ricambio" message="Aggiungi ricambi in magazzino per avere i suggerimenti" testID="scorte-empty" />}
        />
      )}
      {changed.length ? (
        <View style={[styles.sticky, { paddingBottom: insets.bottom + 8 }]}>
          <Button
            label={`Applica scorte suggerite (${selected.length})`}
            icon="check-all"
            onPress={() => apply.mutate()}
            loading={apply.isPending}
            disabled={!selected.length}
            full
            testID="scorte-apply-button"
          />
        </View>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  hint: { color: colors.muted, fontSize: fontSizes.sm, marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  values: { flexDirection: "row", alignItems: "center", gap: 4 },
  old: { color: colors.muted, fontFamily: fonts.displayBold, fontSize: 18 },
  new: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 24 },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
}));
