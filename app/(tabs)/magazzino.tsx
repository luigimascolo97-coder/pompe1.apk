import type React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { CATEGORY_LABELS, eur } from "@/src/lib/format";
import type { Part, Vehicle } from "@/src/lib/types";
import { TransferSheet } from "@/src/components/transfer-sheet";
import { RefillSheet, useRefill } from "@/src/components/refill-sheet";
import { VoiceFab } from "@/src/components/voice-fab";
import { usesNativeTabs } from "@/src/navigation";
import { Badge, Button, Chip, ChipRow, EmptyState, ErrorBanner, FAB, Header, IconButton, Input, LoadingView, MaterialCommunityIcons, MiniBar } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

const CATEGORIES: { value: string; label: string }[] = [
  { value: "tutti", label: "Tutti" },
  { value: "pompe", label: "Pompe" },
  { value: "pompette", label: "Pompette" },
  { value: "iniettori", label: "Iniettori" },
  { value: "polverizzatori", label: "Polverizzatori" },
  { value: "testine", label: "Testine" },
  { value: "dischi_camme", label: "Dischi a camme" },
  { value: "pistoni_anticipo", label: "Pistoni anticipo dinamico" },
  { value: "filtri", label: "Filtri" },
  { value: "ricambi", label: "Ricambi" },
];

export default function MagazzinoScreen() {
  return (
    <Protected>
      <Magazzino />
    </Protected>
  );
}

function Magazzino() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;

  const [category, setCategory] = useState("tutti");
  const [search, setSearch] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [moving, setMoving] = useState<Part | null>(null);
  // "officina" oppure id del mezzo aziendale; ?w=furgone (da Home) apre il primo mezzo
  // la scelta manuale vale finché non si riapre il magazzino da Home (nuovo t)
  const { w, t } = useLocalSearchParams<{ w?: string; t?: string }>();
  const [picked, setPicked] = useState<{ t?: string; value: string } | null>(null);

  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const vehicles = useMemo(() => vehiclesQ.data ?? [], [vehiclesQ.data]);
  // il furgone è il magazzino più usato: si apre per primo
  const fromParam = !w || w === "furgone" ? (vehicles[0]?.id ?? "officina") : w;
  const [refillOpen, setRefillOpen] = useState(false);
  const warehouse = picked && picked.t === t ? picked.value : fromParam;
  const setWarehouse = (value: string) => setPicked({ t, value });
  const van = vehicles.find((v) => v.id === warehouse);
  const isVan = warehouse !== "officina";

  const q = useQuery({
    queryKey: ["parts", warehouse],
    queryFn: () => api.get<Part[]>(`/api/parts?warehouse=${warehouse}`),
    enabled: !vehiclesQ.isLoading,
  });
  const refillQ = useRefill(isVan ? warehouse : null);
  const refillCount = (refillQ.data ?? []).filter((r) => r.proposed > 0).length;

  const restock = useMutation({
    mutationFn: (p: { id: string; delta: number }) => api.post<Part>(`/api/parts/${p.id}/stock`, { delta: p.delta }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.show("Giacenza aggiornata");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore aggiornamento", "error"),
  });

  const filtered = useMemo(() => {
    let list = q.data ?? [];
    if (category !== "tutti") list = list.filter((p) => p.category === category);
    if (onlyLow) list = list.filter((p) => p.quantity <= p.min_stock);
    const s = search.trim().toLowerCase();
    if (s) {
      const compact = s.replace(/[\s.\-/]/g, "");
      const codeOf = (c?: string) => (c ?? "").toLowerCase().replace(/[\s.\-/]/g, "");
      list = list.filter(
        (p) =>
          [p.name, p.code, p.supplier, ...(p.alt_codes ?? []).map((c) => c.code)].some((f) => (f ?? "").toLowerCase().includes(s)) ||
          (compact.length >= 3 && [p.code, ...(p.alt_codes ?? []).map((c) => c.code)].some((c) => codeOf(c).includes(compact))),
      );
    }
    return list;
  }, [q.data, category, onlyLow, search]);

  const lowCount = (q.data ?? []).filter((p) => p.quantity <= p.min_stock).length;
  const totalValue = (q.data ?? []).reduce((acc, p) => acc + (p.purchase_price ?? 0) * (p.quantity ?? 0), 0);

  return (
    <Protected>
      <View style={styles.screen} testID="magazzino-screen">
        <Header
          title="Magazzino"
          subtitle={`${isVan ? `${van?.name ?? "Furgone"} · ` : ""}${q.data?.length ?? 0} articoli · valore € ${totalValue.toFixed(0)}`}
          right={<IconButton icon="history" onPress={() => router.push(`/movimenti?w=${warehouse}`)} testID="magazzino-history-button" />}
        />
        <View style={styles.segment} testID="magazzino-switch">
          {vehicles.length === 0 ? (
            <SegmentButton label="Furgone" icon="van-utility" selected={false} onPress={() => router.push("/flotta")} testID="magazzino-switch-furgone" />
          ) : (
            vehicles.map((v) => (
              <SegmentButton key={v.id} label={vehicles.length === 1 ? "Furgone" : v.name} icon="van-utility" selected={warehouse === v.id} onPress={() => setWarehouse(v.id)} testID={`magazzino-switch-${v.id}`} />
            ))
          )}
          <SegmentButton label="Officina" icon="garage" selected={!isVan} onPress={() => setWarehouse("officina")} testID="magazzino-switch-officina" />
        </View>
        {isVan ? (
          <View style={styles.vanActions}>
            <Button label="Scansiona" icon="line-scan" size="sm" onPress={() => router.push(`/scansiona?warehouse=${warehouse}`)} testID="van-scan-button" style={styles.vanBtn} />
            <Button label="Lettore codici" icon="barcode-scan" variant="secondary" size="sm" onPress={() => router.push("/lettore")} testID="van-reader-button" style={styles.vanBtn} />
            <Button label="Inventario" icon="clipboard-check-outline" variant="secondary" size="sm" onPress={() => router.push(`/inventario/${warehouse}`)} testID="van-inventory-button" style={styles.vanBtn} />
            <Button label="Consumi" icon="chart-box-outline" variant="secondary" size="sm" onPress={() => router.push(`/consumi/${warehouse}`)} testID="van-usage-button" style={styles.vanBtn} />
            <Button label="Lista di carico" icon="clipboard-list-outline" variant="secondary" size="sm" onPress={() => router.push(`/carico/${warehouse}`)} testID="van-loadlist-button" style={styles.vanBtn} />
            <Button
              label={refillCount ? `Ricarica (${refillCount})` : "Ricarica"}
              icon="refresh"
              variant={refillCount ? "primary" : "secondary"}
              size="sm"
              onPress={() => setRefillOpen(true)}
              testID="van-refill-button"
              style={styles.vanBtn}
            />
          </View>
        ) : (
          <View style={styles.vanActions}>
            <Button label="Scansiona" icon="line-scan" size="sm" onPress={() => router.push("/scansiona?warehouse=officina")} testID="workshop-scan-button" style={styles.vanBtn} />
            <Button label="Lettore codici" icon="barcode-scan" variant="secondary" size="sm" onPress={() => router.push("/lettore")} testID="workshop-reader-button" style={styles.vanBtn} />
            <Button label="Listino fornitore" icon="file-table-outline" variant="secondary" size="sm" onPress={() => router.push("/listino")} testID="workshop-pricelist-button" style={styles.vanBtn} />
            <Button label="Fornitori" icon="truck-delivery-outline" variant="secondary" size="sm" onPress={() => router.push("/fornitori")} testID="workshop-suppliers-button" style={styles.vanBtn} />
            <Button label="Ordine fornitori" icon="whatsapp" variant="secondary" size="sm" onPress={() => router.push("/ordini")} testID="workshop-orders-button" style={styles.vanBtn} />
            <Button label="Scorte" icon="chart-timeline-variant" variant="secondary" size="sm" onPress={() => router.push("/scorte")} testID="workshop-stock-button" style={styles.vanBtn} />
            <Button label="Margini" icon="cash-plus" variant="secondary" size="sm" onPress={() => router.push("/margini")} testID="workshop-margins-button" style={styles.vanBtn} />
          </View>
        )}
        <View style={styles.searchWrap}>
          <Input
            testID="magazzino-search-input"
            placeholder="Cerca nome, codice, fornitore…"
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>
        <ChipRow testID="magazzino-filter-chips">
          {CATEGORIES.map((c) => (
            <Chip key={c.value} label={c.label} selected={category === c.value} onPress={() => setCategory(c.value)} testID={`magazzino-filter-${c.value}`} />
          ))}
          <Chip label={`Scorte basse${lowCount ? ` (${lowCount})` : ""}`} selected={onlyLow} onPress={() => setOnlyLow((v) => !v)} testID="magazzino-filter-scorte-basse" />
        </ChipRow>

        {q.isLoading || vehiclesQ.isLoading ? (
          <LoadingView />
        ) : q.isError ? (
          <ErrorBanner message="Impossibile caricare il magazzino" onRetry={() => q.refetch()} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 170 + bottomChrome }}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
            renderItem={({ item }) => (
              <PartCard
                part={item}
                onPress={() => router.push(`/ricambio/${item.id}`)}
                onRestock={() => restock.mutate({ id: item.id, delta: 1 })}
                onUse={() => restock.mutate({ id: item.id, delta: -1 })}
                onMove={() => setMoving(item)}
              />
            )}
            ListEmptyComponent={
              <EmptyState
                icon="package-variant-closed"
                title={isVan ? "Furgone vuoto" : "Nessun ricambio trovato in magazzino"}
                message={
                  search || onlyLow || category !== "tutti"
                    ? "Nessun risultato per i filtri attivi"
                    : isVan
                      ? "Aggiungi merce qui, oppure dal magazzino Officina tocca ⇄ per caricarla sul furgone"
                      : "Aggiungi il primo ricambio al magazzino"
                }
                testID="magazzino-empty"
              />
            }
          />
        )}

        <FAB
          label={isVan ? "Aggiungi al furgone" : "Aggiungi ricambio"}
          icon="plus"
          onPress={() => router.push(isVan ? `/ricambio/nuova?vehicle=${warehouse}` : "/ricambio/nuova")}
          bottom={bottomChrome + 16}
          testID="nuovo-ricambio-fab"
        />
        <TransferSheet part={moving} onClose={() => setMoving(null)} />
        {isVan ? <RefillSheet vehicleId={warehouse} visible={refillOpen} onClose={() => setRefillOpen(false)} /> : null}

        <VoiceFab bottom={bottomChrome + 16} />
      </View>
    </Protected>
  );
}

function SegmentButton({ label, icon, selected, onPress, testID }: { label: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; selected: boolean; onPress: () => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.segBtn, selected && { backgroundColor: colors.brandPrimary }]} testID={testID} accessibilityRole="tab" accessibilityState={{ selected }}>
      <MaterialCommunityIcons name={icon} size={20} color={selected ? colors.onBrandPrimary : colors.onSurfaceSecondary} />
      <Text style={[styles.segText, { color: selected ? colors.onBrandPrimary : colors.onSurfaceSecondary }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function PartCard({ part, onPress, onRestock, onUse, onMove }: { part: Part; onPress: () => void; onRestock: () => void; onUse: () => void; onMove: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const low = part.quantity <= part.min_stock;
  const ratio = part.min_stock > 0 ? part.quantity / Math.max(part.min_stock * 2, part.quantity, 1) : 1;
  const tone = low ? (part.quantity <= 0 ? "error" : "warning") : "success";
  return (
    <View style={styles.card} testID={`part-card-${part.id}`}>
      <View style={styles.rowTop}>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Text style={styles.name}>{part.name}</Text>
            {low ? <Badge label={part.quantity <= 0 ? "ESAURITO" : "SOTTO SCORTA"} tone={part.quantity <= 0 ? "error" : "warning"} testID={`part-low-badge-${part.id}`} /> : null}
          </View>
          <Text style={styles.sub}>
            {CATEGORY_LABELS[part.category] ?? part.category}
            {part.code ? ` · Cod. ${part.code}` : ""}
            {part.alt_codes?.length ? ` · +${part.alt_codes.length} cod.` : ""}
            {part.location ? ` · ${part.location}` : ""}
          </Text>
        </View>
        <View style={styles.qtyBox}>
          <Text style={[styles.qty, { color: low ? colors.error : colors.onSurface }]} testID={`part-qty-${part.id}`}>
            {part.quantity}
          </Text>
          <Text style={styles.qtyLabel}>in giacenza</Text>
        </View>
      </View>
      <View style={styles.barRow}>
        <MiniBar ratio={ratio} tone={tone} />
        <Text style={styles.minLabel}>min. {part.min_stock}</Text>
      </View>
      <View style={styles.rowTop}>
        <Text style={styles.price}>{part.sale_price > 0 ? eur(part.sale_price) : "—"}</Text>
        <View style={styles.actions}>
          <IconButton icon="pencil" onPress={onPress} testID={`part-edit-${part.id}`} />
          <IconButton icon="swap-horizontal" onPress={onMove} testID={`part-transfer-${part.id}`} />
          <IconButton icon="minus-circle" onPress={onUse} testID={`part-use-${part.id}`} />
          <IconButton icon="plus-circle" onPress={onRestock} testID={`part-restock-${part.id}`} tone="brand" />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  segment: { flexDirection: "row", gap: spacing.xs, marginHorizontal: spacing.lg, marginBottom: spacing.md, padding: 4, borderRadius: 16, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  segBtn: { flex: 1, minHeight: 48, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingHorizontal: spacing.sm },
  segText: { fontSize: fontSizes.base, fontWeight: "700" },
  vanActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.md },
  vanBtn: { flexGrow: 1, flexBasis: "45%" },
  searchWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  card: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: spacing.lg, gap: spacing.md },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  name: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm, marginTop: 2 },
  qtyBox: { alignItems: "flex-end" },
  qty: { fontFamily: fonts.displayBold, fontSize: 26, lineHeight: 28 },
  qtyLabel: { color: colors.muted, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.5 },
  barRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  minLabel: { color: colors.muted, fontSize: fontSizes.sm },
  price: { color: colors.onSurfaceSecondary, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  actions: { flexDirection: "row", gap: spacing.xs },
}));
