import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import type { Vehicle } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { Chip, ChipRow, EmptyState, ErrorBanner, Header, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface Move {
  id: string;
  part_id: string;
  part_name: string;
  code: string;
  kind: string;
  quantity: number;
  from_name: string;
  to_name?: string;
  from_wh?: string;
  to_wh?: string;
  job_label?: string;
  user_name: string;
  note?: string;
  created_at: string;
}

const KIND: Record<string, { label: string; icon: string }> = {
  nuovo: { label: "Nuovo articolo", icon: "plus-box-outline" },
  carico: { label: "Carico", icon: "arrow-down-bold-box-outline" },
  scarico: { label: "Scarico", icon: "arrow-up-bold-box-outline" },
  rettifica: { label: "Rettifica giacenza", icon: "pencil-box-outline" },
  lavoro: { label: "Usato nel lavoro", icon: "wrench-outline" },
  reso: { label: "Reso dal lavoro", icon: "undo-variant" },
  trasferimento: { label: "Spostato", icon: "swap-horizontal" },
  inventario: { label: "Correzione inventario", icon: "clipboard-check-outline" },
  eliminato: { label: "Articolo eliminato", icon: "delete-outline" },
};

export function fmtDateTime(s: string): string {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return d.toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function MovimentiRoute() {
  return (
    <Protected>
      <Movimenti />
    </Protected>
  );
}

function Movimenti() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { w, part } = useLocalSearchParams<{ w?: string; part?: string }>();
  const [wh, setWh] = useState(w ?? "");

  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const params = new URLSearchParams();
  if (part) params.set("part_id", part);
  else if (wh) params.set("warehouse", wh);
  const q = useQuery({ queryKey: ["moves", part ?? "", wh], queryFn: () => api.get<Move[]>(`/api/moves?${params.toString()}`) });
  const items = q.data ?? [];

  return (
    <Screen testID="movimenti-screen">
      <Header title="Storico movimenti" subtitle={part ? items[0]?.part_name ?? "Ricambio" : `${items.length} movimenti`} onBack={() => safeBack(router)} />
      {!part ? (
        <ChipRow testID="movimenti-filter">
          <Chip label="Tutti" selected={!wh} onPress={() => setWh("")} testID="movimenti-filter-tutti" />
          {(vehiclesQ.data ?? []).map((v) => (
            <Chip key={v.id} label={v.name} selected={wh === v.id} onPress={() => setWh(v.id)} testID={`movimenti-filter-${v.id}`} />
          ))}
          <Chip label="Officina" selected={wh === "officina"} onPress={() => setWh("officina")} testID="movimenti-filter-officina" />
        </ChipRow>
      ) : null}
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile caricare lo storico" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => {
            const k = KIND[item.kind] ?? { label: item.kind, icon: "circle-outline" };
            // per uno spostamento il segno dipende dal punto di vista: entrata (+) o uscita (−)
            const incoming = part ? item.part_id !== part : !!wh && item.to_wh === wh;
            const outgoing = part ? item.part_id === part : !!wh && item.from_wh === wh;
            const transfer = item.kind === "trasferimento" && !incoming && !outgoing;
            const positive = item.kind === "trasferimento" ? incoming : item.quantity > 0;
            return (
              <View style={styles.row} testID={`move-${item.id}`}>
                <MaterialCommunityIcons name={k.icon as never} size={24} color={transfer ? colors.brandPrimary : positive ? colors.success : colors.error} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name} onPress={() => router.push(`/ricambio/${item.part_id}`)}>
                    {item.part_name}
                  </Text>
                  <Text style={styles.sub}>
                    {k.label} · {transfer ? `${item.from_name} → ${item.to_name}` : item.from_name}
                    {item.job_label ? ` · ${item.job_label}` : ""}
                    {item.note ? ` · ${item.note}` : ""}
                  </Text>
                  <Text style={styles.meta}>
                    {fmtDateTime(item.created_at)}
                    {item.user_name ? ` · ${item.user_name}` : ""}
                  </Text>
                </View>
                <Text style={[styles.qty, { color: transfer ? colors.brandPrimary : positive ? colors.success : colors.error }]}>
                  {transfer ? "" : positive ? "+" : "−"}
                  {Math.abs(item.quantity)}
                </Text>
              </View>
            );
          }}
          ListEmptyComponent={<EmptyState icon="history" title="Nessun movimento" message="Carichi, scarichi, spostamenti e ricambi usati nei lavori compariranno qui" testID="movimenti-empty" />}
        />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.onSurfaceSecondary, fontSize: fontSizes.sm },
  meta: { color: colors.muted, fontSize: fontSizes.sm },
  qty: { fontFamily: fonts.displayBold, fontSize: 22, minWidth: 40, textAlign: "right" },
}));
