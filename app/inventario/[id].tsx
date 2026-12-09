import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { parseImporto } from "@/src/lib/format";
import type { Part, Vehicle } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { Button, ConfirmDialog, EmptyState, ErrorBanner, Header, IconButton, LoadingView, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export default function InventarioRoute() {
  return (
    <Protected>
      <Inventario />
    </Protected>
  );
}

function Inventario() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  // conteggi inseriti: se un pezzo non è toccato vale la giacenza attuale
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);

  const vehicleQ = useQuery({ queryKey: ["vehicle", id], queryFn: () => api.get<Vehicle>(`/api/vehicles/${id}`) });
  const q = useQuery({ queryKey: ["parts", id], queryFn: () => api.get<Part[]>(`/api/parts?warehouse=${id}`) });
  const parts = q.data ?? [];

  const counted = (p: Part) => {
    const raw = counts[p.id];
    if (raw === undefined || raw.trim() === "") return p.quantity;
    const n = parseImporto(raw);
    return isNaN(n) || n < 0 ? NaN : n;
  };
  const invalid = parts.some((p) => isNaN(counted(p)));
  const diffs = parts.filter((p) => !isNaN(counted(p)) && Math.abs(counted(p) - p.quantity) > 0.001);

  const save = useMutation({
    mutationFn: () => api.post<{ fixed: { name: string; diff: number }[] }>(`/api/vans/${id}/inventory`, { items: diffs.map((p) => ({ part_id: p.id, counted: counted(p) })) }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      queryClient.invalidateQueries({ queryKey: ["moves"] });
      setCounts({});
      setConfirm(false);
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.show(r.fixed.length ? `Inventario salvato: ${r.fixed.length} correzioni` : "Conteggio registrato: tutto corrisponde");
      safeBack(router);
    },
    onError: (e) => {
      setConfirm(false);
      toast.show(e instanceof Error ? e.message : "Errore", "error");
    },
  });

  const step = (p: Part, d: number) => setCounts((c) => ({ ...c, [p.id]: String(Math.max(0, (isNaN(counted(p)) ? p.quantity : counted(p)) + d)) }));

  return (
    <Screen testID="inventario-screen">
      <Header title="Inventario furgone" subtitle={`${vehicleQ.data?.name ?? "Furgone"} · conta i pezzi e correggi`} onBack={() => safeBack(router)} />
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile caricare la merce del furgone" onRetry={() => q.refetch()} />
      ) : parts.length === 0 ? (
        <EmptyState icon="van-utility" title="Furgone vuoto" message="Non ci sono pezzi da contare" testID="inventario-empty" />
      ) : (
        <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={100} keyboardShouldPersistTaps="handled">
          <Text style={styles.hint}>Scrivi quanti pezzi trovi davvero sul furgone. Le righe che non tocchi restano uguali.</Text>
          {parts.map((p) => {
            const c = counted(p);
            const diff = isNaN(c) ? 0 : Math.round((c - p.quantity) * 100) / 100;
            return (
              <View key={p.id} style={[styles.row, diff !== 0 && { borderColor: colors.warning }]} testID={`inventario-row-${p.id}`}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name}>{p.name}</Text>
                  <Text style={styles.sub}>
                    In app: {p.quantity}
                    {diff !== 0 ? <Text style={{ color: diff > 0 ? colors.success : colors.error }}>{`  ·  ${diff > 0 ? "+" : ""}${diff}`}</Text> : null}
                    {isNaN(c) ? <Text style={{ color: colors.error }}>  · valore non valido</Text> : null}
                  </Text>
                </View>
                <IconButton icon="minus-circle" onPress={() => step(p, -1)} testID={`inventario-minus-${p.id}`} />
                <TextInput
                  style={styles.input}
                  value={counts[p.id] ?? String(p.quantity)}
                  onChangeText={(v) => setCounts((cs) => ({ ...cs, [p.id]: v }))}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  testID={`inventario-input-${p.id}`}
                />
                <IconButton icon="plus-circle" tone="brand" onPress={() => step(p, 1)} testID={`inventario-plus-${p.id}`} />
              </View>
            );
          })}
          <View style={{ height: 120 + insets.bottom }} />
        </KeyboardAwareScrollView>
      )}
      {parts.length > 0 ? (
        <KeyboardStickyView style={[styles.sticky, { paddingBottom: insets.bottom + 8 }]} offset={{ closed: 0, opened: -12 }}>
          <Button
            label={diffs.length ? `Correggi ${diffs.length} ${diffs.length === 1 ? "differenza" : "differenze"}` : "Conferma: tutto corrisponde"}
            icon="check-all"
            onPress={() => setConfirm(true)}
            disabled={invalid}
            full
            testID="inventario-save-button"
          />
        </KeyboardStickyView>
      ) : null}
      <ConfirmDialog
        visible={confirm}
        title={diffs.length ? "Confermi le correzioni?" : "Confermi il conteggio?"}
        message={diffs.length ? diffs.map((p) => `${p.name}: ${p.quantity} → ${counted(p)}`).join("\n") : "Il furgone corrisponde all'app. Registro il conteggio di oggi."}
        confirmLabel="Conferma"
        destructive={false}
        onConfirm={() => save.mutate()}
        onCancel={() => setConfirm(false)}
        loading={save.isPending}
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  content: { padding: spacing.lg, gap: spacing.sm },
  hint: { color: colors.muted, fontSize: fontSizes.sm, marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  input: { width: 64, height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceTertiary, color: colors.onSurface, textAlign: "center", fontFamily: fonts.displayBold, fontSize: 22 },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
}));
