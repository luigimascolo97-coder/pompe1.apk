import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { CATEGORY_LABELS, eur } from "@/src/lib/format";
import type { Part, Vehicle } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { Badge, EmptyState, ErrorBanner, FAB, Header, IconButton, LoadingView, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { TransferSheet } from "@/src/components/transfer-sheet";
import { useState } from "react";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export default function FurgoneRoute() {
  return (
    <Protected>
      <MagazzinoFurgone />
    </Protected>
  );
}

function MagazzinoFurgone() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [moving, setMoving] = useState<Part | null>(null);

  const vehicleQ = useQuery({ queryKey: ["vehicle", id], queryFn: () => api.get<Vehicle>(`/api/vehicles/${id}`) });
  const q = useQuery({ queryKey: ["parts", "van", id], queryFn: () => api.get<Part[]>(`/api/parts?warehouse=${id}`) });

  const adjust = useMutation({
    mutationFn: (p: { id: string; delta: number }) => api.post<Part & { workshop_note?: string }>(`/api/parts/${p.id}/stock`, { delta: p.delta }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      if (r.workshop_note) toast.show(r.workshop_note, "error");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const items = q.data ?? [];
  const pezzi = items.reduce((a, p) => a + p.quantity, 0);
  const valore = items.reduce((a, p) => a + p.quantity * (p.sale_price || 0), 0);

  return (
    <Screen testID="furgone-screen">
      <Header
        title="Magazzino mezzo"
        subtitle={`${vehicleQ.data?.name ?? ""}${vehicleQ.data?.plate ? ` · ${vehicleQ.data.plate}` : ""} · ${pezzi} pz · ${eur(valore)}`}
        onBack={() => safeBack(router)}
        right={<IconButton icon="pencil-outline" onPress={() => router.push(`/veicolo/${id}`)} testID="furgone-edit" />}
      />
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile caricare la merce del mezzo" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 120 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => {
            const low = item.quantity <= item.min_stock;
            return (
              <View style={styles.card} testID={`furgone-part-${item.id}`}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name} onPress={() => router.push(`/ricambio/${item.id}`)}>
                    {item.name}
                  </Text>
                  <Text style={styles.sub}>
                    {CATEGORY_LABELS[item.category] ?? item.category}
                    {item.code ? ` · Cod. ${item.code}` : ""} · min. {item.min_stock}
                  </Text>
                  {low ? <Badge label={item.quantity <= 0 ? "ESAURITO" : "SOTTO SCORTA"} tone={item.quantity <= 0 ? "error" : "warning"} testID={`furgone-low-${item.id}`} /> : null}
                </View>
                <IconButton icon="swap-horizontal" onPress={() => setMoving(item)} testID={`furgone-transfer-${item.id}`} />
                <IconButton icon="minus-circle" onPress={() => adjust.mutate({ id: item.id, delta: -1 })} testID={`furgone-minus-${item.id}`} />
                <Text style={[styles.qty, low && { color: colors.error }]} testID={`furgone-qty-${item.id}`}>
                  {item.quantity}
                </Text>
                <IconButton icon="plus-circle" onPress={() => adjust.mutate({ id: item.id, delta: 1 })} tone="brand" testID={`furgone-plus-${item.id}`} />
              </View>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon="truck-outline"
              title="Nessuna merce sul mezzo"
              message="Registra i ricambi che porti sul furgone, oppure aprili dal Magazzino e tocca «Carica sul furgone»"
              testID="furgone-empty"
            />
          }
        />
      )}
      <FAB label="Aggiungi merce" icon="plus" onPress={() => router.push(`/ricambio/nuova?vehicle=${id}`)} bottom={insets.bottom + 16} testID="furgone-add-fab" />
      <TransferSheet part={moving} onClose={() => setMoving(null)} />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  qty: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 24, minWidth: 36, textAlign: "center" },
}));
