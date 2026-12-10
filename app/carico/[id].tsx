import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Modal, Platform, Pressable, RefreshControl, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { parseImporto } from "@/src/lib/format";
import type { Part, Vehicle } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { Button, EmptyState, ErrorBanner, FAB, Header, IconButton, Input, LoadingView, MaterialCommunityIcons, Screen, SelectSheet } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { RestockCard } from "@/src/components/restock-card";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface LoadItem {
  id: string;
  part_id: string;
  name: string;
  code: string;
  quantity: number;
  loaded: boolean;
  loaded_by: string;
  jobs?: string[];
  workshop_available: number;
}

export default function CaricoRoute() {
  return (
    <Protected>
      <ListaCarico />
    </Protected>
  );
}

function ListaCarico() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [picker, setPicker] = useState(false);
  const [selected, setSelected] = useState<Part | null>(null);
  const [qty, setQty] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const vehicleQ = useQuery({ queryKey: ["vehicle", id], queryFn: () => api.get<Vehicle>(`/api/vehicles/${id}`) });
  const q = useQuery({ queryKey: ["loadlist", id], queryFn: () => api.get<LoadItem[]>(`/api/vans/${id}/loadlist`) });
  const workshopQ = useQuery({ queryKey: ["parts", "officina"], queryFn: () => api.get<Part[]>("/api/parts?warehouse=officina") });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["loadlist", id] });
    queryClient.invalidateQueries({ queryKey: ["parts"] });
    queryClient.invalidateQueries({ queryKey: ["moves"] });
  };

  const add = useMutation({
    mutationFn: () => api.post<LoadItem>(`/api/vans/${id}/loadlist`, { part_id: selected!.id, quantity: parseImporto(qty) }),
    onSuccess: () => {
      refresh();
      setSelected(null);
      toast.show("Aggiunto alla lista di carico");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const load = useMutation({
    mutationFn: (itemId: string) => api.post<LoadItem>(`/api/vans/${id}/loadlist/${itemId}/load`, {}),
    onSuccess: (it) => {
      refresh();
      toast.show(`${it.quantity} × ${it.name} caricati sul furgone`);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });
  const remove = useMutation({
    mutationFn: (itemId: string) => api.delete(`/api/vans/${id}/loadlist/${itemId}`),
    onSuccess: refresh,
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });
  const clear = useMutation({
    mutationFn: () => api.delete(`/api/vans/${id}/loadlist?only_loaded=1`),
    onSuccess: () => {
      refresh();
      toast.show("Voci caricate rimosse");
    },
  });

  const all = q.data ?? [];
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const items = words.length ? all.filter((i) => words.every((w) => `${i.name} ${i.code ?? ""}`.toLowerCase().includes(w))) : all;
  const todo = all.filter((i) => !i.loaded).length; // conteggi sempre sull'intera lista, anche con la ricerca
  const done = all.length - todo;

  const submit = () => {
    const n = parseImporto(qty);
    if (isNaN(n) || n <= 0) return setError("Quantità non valida");
    setError(null);
    add.mutate();
  };

  return (
    <Screen testID="carico-screen">
      <Header
        title="Lista di carico"
        subtitle={`${vehicleQ.data?.name ?? "Furgone"} · ${todo} da caricare · ${done} caricati`}
        onBack={() => safeBack(router)}
        right={done > 0 ? <IconButton icon="broom" onPress={() => clear.mutate()} testID="carico-clear-button" /> : undefined}
      />
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile caricare la lista" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 120 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View style={{ gap: spacing.sm }}>
              <RestockCard vanId={id} />
              {all.length ? (
                <Input
                  testID="carico-search-input"
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Cerca prodotto o codice nella lista…"
                  autoCorrect={false}
                  autoCapitalize="none"
                  right={
                    search ? (
                      <Pressable onPress={() => setSearch("")} hitSlop={8} style={styles.searchIcon} accessibilityLabel="Cancella ricerca" testID="carico-search-clear">
                        <MaterialCommunityIcons name="close-circle" size={20} color={colors.muted} />
                      </Pressable>
                    ) : (
                      <View style={styles.searchIcon}>
                        <MaterialCommunityIcons name="magnify" size={22} color={colors.muted} />
                      </View>
                    )
                  }
                />
              ) : null}
              <Text style={styles.hint}>Spunta un pezzo quando lo metti sul furgone: passa dall&apos;officina al furgone in automatico.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const short = !item.loaded && item.workshop_available < item.quantity;
            return (
              <View style={[styles.row, item.loaded && { opacity: 0.55 }]} testID={`carico-item-${item.id}`}>
                <Pressable
                  onPress={() => !item.loaded && load.mutate(item.id)}
                  disabled={item.loaded || load.isPending}
                  style={styles.check}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.loaded }}
                  testID={`carico-check-${item.id}`}
                >
                  <MaterialCommunityIcons name={item.loaded ? "checkbox-marked" : "checkbox-blank-outline"} size={32} color={item.loaded ? colors.success : colors.brandPrimary} />
                </Pressable>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.name, item.loaded && { textDecorationLine: "line-through" }]}>{item.name}</Text>
                  <Text style={[styles.sub, short && { color: colors.error }]}>
                    {item.loaded ? `Caricato${item.loaded_by ? ` da ${item.loaded_by}` : ""}` : `In officina: ${item.workshop_available}${short ? " — non basta" : ""}`}
                    {item.code ? ` · Cod. ${item.code}` : ""}
                  </Text>
                  {item.jobs?.length ? <Text style={styles.sub}>Per: {item.jobs.join(", ")}</Text> : null}
                </View>
                <Text style={styles.qty}>{item.quantity}</Text>
                {!item.loaded ? <IconButton icon="close" onPress={() => remove.mutate(item.id)} tone="danger" testID={`carico-remove-${item.id}`} /> : null}
              </View>
            );
          }}
          ListEmptyComponent={words.length && all.length ? <Text style={styles.hint} testID="carico-no-results">Nessun pezzo della lista corrisponde a «{search.trim()}»</Text> : <EmptyState icon="clipboard-list-outline" title="Lista vuota" message="Aggiungi i pezzi da portare prima di partire per un intervento fuori sede" testID="carico-empty" />}
        />
      )}
      <FAB label="Aggiungi pezzo" icon="plus" onPress={() => setPicker(true)} bottom={insets.bottom + 16} testID="carico-add-fab" />

      <SelectSheet
        visible={picker}
        title="Pezzo dall'officina"
        options={(workshopQ.data ?? []).map((p) => ({ value: p.id, label: p.name, sub: `${p.code ? `Cod. ${p.code} · ` : ""}In officina ${p.quantity}`, search: `${p.code ?? ""} ${(p.alt_codes ?? []).map((c) => c.code).join(" ")} ${p.category ?? ""} ${p.supplier ?? ""}` }))}
        searchable
        searchPlaceholder="Scrivi nome o codice del pezzo…"
        value={null}
        onSelect={(v) => {
          setSelected((workshopQ.data ?? []).find((p) => p.id === v) ?? null);
          setQty("1");
          setError(null);
        }}
        onClose={() => setPicker(false)}
        testID="carico-part-picker"
      />
      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
            <Text style={styles.title}>{selected?.name}</Text>
            <Text style={styles.sub}>In officina: {selected?.quantity ?? 0} pz</Text>
            <Input label="Quantità da caricare" testID="carico-qty-input" value={qty} onChangeText={(v) => {
              setQty(v);
              setError(null);
            }} keyboardType="decimal-pad" autoFocus />
            {error ? (
              <Text style={styles.error} testID="carico-error">
                {error}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setSelected(null)} testID="carico-cancel-button" style={{ flex: 1 }} />
              <Button label="Aggiungi" size="sm" onPress={submit} loading={add.isPending} testID="carico-save-button" style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  searchIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  hint: { color: colors.muted, fontSize: fontSizes.sm, marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.sm },
  check: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  qty: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 24, minWidth: 32, textAlign: "center" },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
}));
