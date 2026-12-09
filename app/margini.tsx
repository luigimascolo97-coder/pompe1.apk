import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import { storage } from "@/src/utils/storage";
import { Badge, Button, Card, Chip, ChipRow, EmptyState, ErrorBanner, Header, LoadingView, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

interface MarginRow {
  part_id: string;
  name: string;
  code: string;
  purchase_price: number;
  sale_price: number;
  unit_margin: number;
  margin_pct: number | null;
  sold_qty: number;
  earned: number;
  revenue: number;
  below_target: boolean;
  target_price: number | null;
}

interface Margins {
  target: number;
  earned_total: number;
  top: MarginRow[];
  below: MarginRow[];
}

const pct = (n: number | null) => (n === null ? "—" : `${String(n).replace(".", ",")}%`);

export default function MarginiRoute() {
  return (
    <Protected>
      <Margini />
    </Protected>
  );
}

function Margini() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"top" | "below">("top");
  const [target, setTarget] = useState(30);

  // margine minimo scelto, ricordato sul dispositivo
  useEffect(() => {
    storage.getItem("margin_target", 30).then((v) => setTarget(Number(v) || 30));
  }, []);
  const chooseTarget = (t: number) => {
    setTarget(t);
    storage.setItem("margin_target", t);
  };

  const q = useQuery({ queryKey: ["insights-margins", target], queryFn: () => api.get<Margins>(`/api/insights/margins?target=${target}`) });
  const d = q.data;
  const rows = tab === "top" ? (d?.top ?? []) : (d?.below ?? []);

  const fix = useMutation({
    mutationFn: (r: MarginRow) => api.patch(`/api/parts/${r.part_id}`, { sale_price: r.target_price }),
    onSuccess: (_x, r) => {
      queryClient.invalidateQueries({ queryKey: ["insights-margins"] });
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      toast.show(`${r.name}: vendita a ${eur(r.target_price ?? 0)}`);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  return (
    <Screen testID="margini-screen">
      <Header title="Margini ricambi" subtitle={d ? `Guadagno ricambi ultimi 12 mesi: ${eur(d.earned_total)}` : "Ultimi 12 mesi"} onBack={() => safeBack(router)} />
      <ChipRow testID="margini-tabs">
        <Chip label="Più redditizi" selected={tab === "top"} onPress={() => setTab("top")} testID="margini-tab-top" />
        <Chip label={`Sotto margine${d ? ` (${d.below.length})` : ""}`} selected={tab === "below"} onPress={() => setTab("below")} testID="margini-tab-below" />
      </ChipRow>
      {tab === "below" ? (
        <ChipRow testID="margini-target">
          {[20, 30, 40, 50].map((t) => (
            <Chip key={t} label={`${t}%`} selected={target === t} onPress={() => chooseTarget(t)} testID={`margini-target-${t}`} />
          ))}
        </ChipRow>
      ) : null}
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile calcolare i margini" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.part_id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item, index }) => (
            <Card onPress={tab === "top" ? () => router.push(`/ricambio/${item.part_id}`) : undefined} testID={`margine-row-${item.part_id}`}>
              <View style={styles.head}>
                {tab === "top" ? <Text style={styles.rank}>{index + 1}</Text> : null}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.sub}>
                    Acquisto {eur(item.purchase_price)} · vendita {item.sale_price ? eur(item.sale_price) : "non impostata"}
                  </Text>
                </View>
                <Badge label={pct(item.margin_pct)} tone={item.below_target ? "error" : "success"} />
              </View>
              {tab === "top" ? (
                <View style={styles.kpis}>
                  <Text style={styles.sub}>Venduti {item.sold_qty}</Text>
                  <Text style={styles.earned}>+{eur(item.earned)}</Text>
                </View>
              ) : item.target_price ? (
                <View style={styles.kpis}>
                  <Text style={styles.sub}>
                    Per il {target}%: <Text style={{ color: colors.brandPrimary, fontWeight: "700" }}>{eur(item.target_price)}</Text>
                  </Text>
                  <Button label="Apri" variant="ghost" size="sm" onPress={() => router.push(`/ricambio/${item.part_id}`)} testID={`margine-open-${item.part_id}`} />
                  <Button label="Applica" icon="tag-arrow-up-outline" size="sm" onPress={() => fix.mutate(item)} loading={fix.isPending && fix.variables?.part_id === item.part_id} testID={`margine-fix-${item.part_id}`} />
                </View>
              ) : null}
            </Card>
          )}
          ListEmptyComponent={
            tab === "top" ? (
              <EmptyState icon="chart-line" title="Nessuna vendita" message="Usa i ricambi nei lavori per vedere quali ti fanno guadagnare di più" testID="margini-empty-top" />
            ) : (
              <EmptyState icon="check-decagram-outline" title="Margini a posto" message={`Tutti i ricambi hanno almeno il ${target}% di margine`} testID="margini-empty-below" />
            )
          }
        />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rank: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 24, minWidth: 28, textAlign: "center" },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  kpis: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, marginTop: spacing.xs },
  earned: { color: colors.success, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
}));
