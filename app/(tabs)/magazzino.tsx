import type React from "react";
import { lab, useLab } from "@/src/lib/lab";
import { openDrawer } from "@/src/components/app-drawer";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { db } from "@/src/local/store";
import { api } from "@/src/lib/api";
import { CATEGORY_LABELS, eur } from "@/src/lib/format";
import type { Part, Vehicle } from "@/src/lib/types";
import { TransferSheet } from "@/src/components/transfer-sheet";
import { useRestockCount } from "@/src/components/restock-card";
import { VoiceFab } from "@/src/components/voice-fab";
import { usesNativeTabs } from "@/src/navigation";
import { Badge, Button, Chip, ChipRow, EmptyState, ErrorBanner, FAB, IconButton, Input, LoadingView, MaterialCommunityIcons, MiniBar, SelectSheet } from "@/src/components/ui";
import { PartPhotoButton } from "@/src/components/part-photo";
import { setPrefs, usePrefs } from "@/src/lib/prefs";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

type View_ = "full" | "compact" | "nophoto";
type SearchField = "tutto" | "nome" | "codice" | "categoria" | "fornitore";
const VIEWS: { value: View_; label: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"] }[] = [
  { value: "full", label: "Schede", icon: "view-agenda-outline" },
  { value: "compact", label: "Compatta", icon: "view-list" },
  { value: "nophoto", label: "Senza foto", icon: "image-off-outline" },
];
const SEARCH_FIELDS: { value: SearchField; label: string }[] = [
  { value: "tutto", label: "Tutto" },
  { value: "nome", label: "Nome" },
  { value: "codice", label: "Codice" },
  { value: "categoria", label: "Categoria" },
  { value: "fornitore", label: "Fornitore" },
];
const SEARCH_PLACEHOLDER: Record<SearchField, string> = {
  tutto: "Cerca nome, codice, fornitore…",
  nome: "Cerca per nome prodotto…",
  codice: "Cerca per codice articolo…",
  categoria: "Cerca per categoria…",
  fornitore: "Cerca per fornitore…",
};

type Sort = "nessuno" | "prezzo_su" | "prezzo_giu" | "qta_su" | "qta_giu" | "recenti" | "usati";
const SORTS: { value: Sort; label: string }[] = [
  { value: "nessuno", label: "Predefinito" },
  { value: "prezzo_su", label: "Prezzo ↑" },
  { value: "prezzo_giu", label: "Prezzo ↓" },
  { value: "qta_su", label: "Quantità ↑" },
  { value: "qta_giu", label: "Quantità ↓" },
  { value: "recenti", label: "Ultimi caricati" },
  { value: "usati", label: "Più usati" },
];
// Officina: prezzo d'acquisto IVA inclusa ("ci"); Furgone: prezzo di vendita "+iva"
const purchaseVat = (p: Part) => (p.purchase_price_vat && p.purchase_price_vat > 0 ? p.purchase_price_vat : (p.purchase_price ?? 0) * 1.22);
const shownPrice = (p: Part) => (p.vehicle_id ? p.sale_price ?? 0 : purchaseVat(p));
const priceLabel = (p: Part) => (p.vehicle_id ? (p.sale_price > 0 ? `${eur(p.sale_price)} +iva` : "—") : purchaseVat(p) > 0 ? `${eur(purchaseVat(p))} ci` : "—");

const isLow = (p: Part, minStock: number) => p.quantity <= (p.min_stock > 0 ? p.min_stock : minStock);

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
  const { minStock, warehouseView: view0 } = usePrefs();
  const view = useLab().thumbs ? view0 : "nophoto"; // Lab: niente miniature // soglia scelta in Impostazioni per i ricambi senza scorta minima propria
  const narrow = useWindowDimensions().width < 600; // telefono: ricerca a tutta larghezza, pulsanti sotto

  const [category, setCategory] = useState("tutti");
  const [search, setSearch] = useState("");
  const [field, setField] = useState<SearchField>("tutto"); // dove cercare: nome, codice, categoria, fornitore
  const [supplier, setSupplier] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [onlyLow, setOnlyLow] = useState(false);
  const [moving, setMoving] = useState<Part | null>(null);
  const [sort, setSort] = useState<Sort>(() => lab<Sort>("sort"));
  const [sortOpen, setSortOpen] = useState(false);
  // pezzi più usati/caricati: somma delle quantità mosse (scarichi su lavori/furgone e carichi da fattura)
  const usageQ = useQuery({
    queryKey: ["parts-usage"],
    enabled: sort === "usati",
    queryFn: async () => {
      const m: Record<string, number> = {};
      for (const mv of (await db()).moves) m[String(mv.part_id)] = (m[String(mv.part_id)] ?? 0) + Math.abs(Number(mv.quantity) || 0);
      return m;
    },
  });
  // "officina" oppure id del mezzo aziendale; ?w=furgone (da Home) apre il primo mezzo
  // la scelta manuale vale finché non si riapre il magazzino da Home (nuovo t)
  const { w, t } = useLocalSearchParams<{ w?: string; t?: string }>();
  const [picked, setPicked] = useState<{ t?: string; value: string } | null>(null);

  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  // solo i furgoni aziendali hanno un inventario (le auto personali no)
  const vehicles = useMemo(() => (vehiclesQ.data ?? []).filter((v) => v.vehicle_type !== "personale"), [vehiclesQ.data]);
  // il furgone è il magazzino più usato: si apre per primo
  const fromParam = !w || w === "furgone" ? (vehicles[0]?.id ?? "officina") : w;
  const [toolsOpen, setToolsOpen] = useState(false);
  const warehouse = picked && picked.t === t ? picked.value : fromParam;
  const setWarehouse = (value: string) => setPicked({ t, value });
  const isVan = warehouse !== "officina";

  const q = useQuery({
    queryKey: ["parts", warehouse],
    queryFn: () => api.get<Part[]>(`/api/parts?warehouse=${warehouse}`),
    enabled: !vehiclesQ.isLoading,
  });
  const restockCount = useRestockCount(isVan ? warehouse : null);
  // funzioni meno usate raccolte in "Altro" (la ricarica è dentro "Da rimettere", con la lista di carico)
  const tools = isVan
    ? [
        { value: `/scansiona?warehouse=${warehouse}`, label: "Scansiona", sub: "Carica merce da foto o bolla" },
        { value: `/inventario/${warehouse}`, label: "Inventario", sub: "Conta i pezzi a bordo" },
        { value: `/consumi/${warehouse}`, label: "Consumi", sub: "Cosa usi di più sul furgone" },
        { value: `/movimenti?w=${warehouse}`, label: "Movimenti", sub: "Storico carichi e scarichi" },
      ]
    : [
        { value: "/scansiona?warehouse=officina", label: "Scansiona", sub: "Carica merce da foto o bolla (solo Officina)" },
        { value: "/movimenti?w=officina", label: "Movimenti", sub: "Carichi, scarichi e trasferimenti Officina → Furgone" },
        { value: "/scorte", label: "Ordini / Scorte", sub: "Scorte basse e ordine fornitori su WhatsApp" },
        { value: "/fornitori", label: "Fornitori e listini", sub: "Anagrafica condivisa con Entrate e Uscite" },
        { value: "/equivalenti", label: "Collega equivalenti", sub: "Stesso pezzo di marche diverse (es. filtro CAV Bosch, UFI, Delphi)" },
      ];

  const restock = useMutation({
    mutationFn: (p: { id: string; delta: number }) => api.post<Part & { workshop_note?: string }>(`/api/parts/${p.id}/stock`, { delta: p.delta }),
    onSuccess: (r, v) => {
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.show(r.workshop_note || (isVan && v.delta > 0 ? "Giacenza furgone aggiornata (scaricata dall'officina)" : "Giacenza aggiornata"), r.workshop_note ? "error" : undefined);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore aggiornamento", "error"),
  });

  const suppliers = useMemo(() => [...new Set((q.data ?? []).map((p) => p.supplier?.trim()).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b)), [q.data]);
  const filtered = useMemo(() => {
    let list = q.data ?? [];
    if (category !== "tutti") list = list.filter((p) => p.category === category);
    if (onlyLow) list = list.filter((p) => isLow(p, minStock));
    if (supplier) list = list.filter((p) => p.supplier?.trim() === supplier);
    const s = search.trim().toLowerCase();
    if (s) {
      const compact = s.replace(/[\s.\-/]/g, "");
      const codeOf = (c?: string) => (c ?? "").toLowerCase().replace(/[\s.\-/]/g, "");
      const codes = (p: Part) => [p.code, ...(p.alt_codes ?? []).map((c) => c.code)];
      const has = (vals: (string | undefined)[]) => vals.some((f) => (f ?? "").toLowerCase().includes(s));
      list = list.filter((p) => {
        const byCode = has(codes(p)) || (compact.length >= 2 && codes(p).some((c) => codeOf(c).includes(compact)));
        if (field === "nome") return has([p.name]);
        if (field === "codice") return byCode;
        if (field === "categoria") return has([CATEGORY_LABELS[p.category] ?? p.category]);
        if (field === "fornitore") return has([p.supplier]);
        return has([p.name, p.supplier, CATEGORY_LABELS[p.category]]) || byCode;
      });
    }
    const use = usageQ.data ?? {};
    const by: Record<Sort, ((a: Part, b: Part) => number) | null> = {
      nessuno: null,
      prezzo_su: (a, b) => shownPrice(a) - shownPrice(b),
      prezzo_giu: (a, b) => shownPrice(b) - shownPrice(a),
      qta_su: (a, b) => a.quantity - b.quantity,
      qta_giu: (a, b) => b.quantity - a.quantity,
      recenti: (a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
      usati: (a, b) => (use[b.id] ?? 0) - (use[a.id] ?? 0),
    };
    return by[sort] ? [...list].sort(by[sort]!) : list;
  }, [q.data, category, onlyLow, search, minStock, field, supplier, sort, usageQ.data]);
  const activeFilters = (field !== "tutto" ? 1 : 0) + (supplier ? 1 : 0);

  const lowCount = (q.data ?? []).filter((p) => isLow(p, minStock)).length;
  const totalValue = (q.data ?? []).reduce((acc, p) => acc + (p.purchase_price ?? 0) * (p.quantity ?? 0), 0);

  return (
    <Protected>
      <View style={styles.screen} testID="magazzino-screen">
        <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
          <View style={styles.titleLine}>
            <IconButton icon="menu" onPress={openDrawer} testID="header-menu-button" />
            <Text style={styles.screenTitle}>Magazzino</Text>
            <Text style={styles.count} numberOfLines={1} testID="magazzino-subtitle">
              {q.data?.length ?? 0} {q.data?.length === 1 ? "articolo" : "articoli"} · {eur(totalValue)}
            </Text>
          </View>
          <View style={styles.segment} testID="magazzino-switch">
            {vehicles.length === 0 ? (
              <SegmentButton label="Furgone" icon="van-utility" selected={false} onPress={() => router.push("/flotta")} testID="magazzino-switch-furgone" />
            ) : (
              vehicles.map((v) => (
                <SegmentButton key={v.id} label={vehicles.length === 1 ? "Furgone" : v.name} icon="van-utility" selected={warehouse === v.id} onPress={() => { setWarehouse(v.id); setSupplier(null); }} testID={`magazzino-switch-${v.id}`} />
              ))
            )}
            <SegmentButton label="Officina" icon="garage" selected={!isVan} onPress={() => { setWarehouse("officina"); setSupplier(null); }} testID="magazzino-switch-officina" />
          </View>
          <View style={[styles.searchRow, narrow && { flexWrap: "wrap" }]}>
            <View style={[narrow ? { width: "100%" } : { flex: 1 }, styles.searchBox]}>
              <View style={{ flex: 1 }}>
                <Input testID="magazzino-search-input" placeholder={SEARCH_PLACEHOLDER[field]} value={search} onChangeText={setSearch} returnKeyType="search" />
              </View>
              {search ? (
                <Pressable onPress={() => setSearch("")} hitSlop={8} style={styles.clearBtn} accessibilityLabel="Svuota ricerca" testID="magazzino-search-clear">
                  <MaterialCommunityIcons name="close-circle" size={24} color={colors.onSurfaceSecondary} />
                </Pressable>
              ) : null}
            </View>
            {isVan ? (
              <QuickButton icon="truck-check-outline" label={restockCount ? `Da rimettere (${restockCount})` : "Da rimettere"} highlight={restockCount > 0} onPress={() => router.push(`/carico/${warehouse}`)} testID="van-restock-button" grow={narrow} />
            ) : (
              <QuickButton icon="cart-outline" label="Ordini / Scorte" onPress={() => router.push("/scorte")} testID="workshop-stock-button" grow={narrow} />
            )}
            <QuickButton icon="dots-horizontal" label="Altro" onPress={() => setToolsOpen(true)} testID="magazzino-tools-button" grow={narrow} />
          </View>
          <View style={styles.toolRow}>
            <QuickButton icon="filter-variant" label={activeFilters ? `Filtri (${activeFilters})` : "Filtri"} highlight={filtersOpen || activeFilters > 0} onPress={() => setFiltersOpen((v) => !v)} testID="magazzino-filters-button" grow />
            <View style={styles.viewSeg} testID="magazzino-view-switch">
              {VIEWS.map((v) => (
                <Pressable key={v.value} onPress={() => void setPrefs({ warehouseView: v.value })} style={[styles.viewBtn, view === v.value && { backgroundColor: colors.brandPrimary }]} testID={`magazzino-view-${v.value}`} accessibilityLabel={v.label} accessibilityState={{ selected: view === v.value }}>
                  <MaterialCommunityIcons name={v.icon} size={20} color={view === v.value ? colors.onBrandPrimary : colors.onSurface} />
                  {narrow ? null : <Text style={[styles.quickText, { color: view === v.value ? colors.onBrandPrimary : colors.onSurface }]}>{v.label}</Text>}
                </Pressable>
              ))}
            </View>
          </View>
          {filtersOpen ? (
            <View style={styles.filterBox} testID="magazzino-filter-bar">
              <Text style={styles.filterLabel}>Cerca in</Text>
              <ChipRow testID="magazzino-field-chips">
                {SEARCH_FIELDS.map((f) => (
                  <Chip key={f.value} label={f.label} selected={field === f.value} onPress={() => setField(f.value)} testID={`magazzino-field-${f.value}`} />
                ))}
              </ChipRow>
              {suppliers.length ? (
                <>
                  <Text style={styles.filterLabel}>Fornitore</Text>
                  <ChipRow testID="magazzino-supplier-chips">
                    <Chip label="Tutti" selected={!supplier} onPress={() => setSupplier(null)} testID="magazzino-supplier-all" />
                    {suppliers.map((sp) => (
                      <Chip key={sp} label={sp} selected={supplier === sp} onPress={() => setSupplier(supplier === sp ? null : sp)} testID={`magazzino-supplier-${sp}`} />
                    ))}
                  </ChipRow>
                </>
              ) : null}
              {activeFilters ? <Pressable onPress={() => { setField("tutto"); setSupplier(null); }} style={styles.resetBtn} testID="magazzino-filters-reset" accessibilityRole="button"><Text style={[styles.link, { color: colors.brandPrimary }]}>Azzera filtri</Text></Pressable> : null}
            </View>
          ) : null}
        </View>
        <ChipRow testID="magazzino-filter-chips">
          <Chip label={`⇅ ${sort === "nessuno" ? "Ordina" : SORTS.find((x) => x.value === sort)!.label}`} selected={sort !== "nessuno"} onPress={() => setSortOpen(true)} testID="magazzino-sort-button" />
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
            contentContainerStyle={{ padding: spacing.lg, gap: view === "compact" ? spacing.xs : spacing.md, paddingBottom: 170 + bottomChrome }}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
            renderItem={({ item }) => (
              <PartCard
                view={view}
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
                  search || onlyLow || category !== "tutti" || supplier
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

        {filtersOpen ? null : <FAB
          label={isVan ? "Aggiungi al furgone" : "Aggiungi ricambio"}
          icon="plus"
          onPress={() => router.push(isVan ? `/ricambio/nuova?vehicle=${warehouse}` : "/ricambio/nuova")}
          bottom={bottomChrome + 16}
          testID="nuovo-ricambio-fab"
        />}
        <TransferSheet part={moving} onClose={() => setMoving(null)} />
        <SelectSheet visible={sortOpen} title="Ordina prodotti" options={SORTS} value={sort} onSelect={(v) => setSort(v as Sort)} onClose={() => setSortOpen(false)} testID="magazzino-sort" />
        <SelectSheet
          visible={toolsOpen}
          title={isVan ? "Strumenti furgone" : "Strumenti officina"}
          options={tools}
          value={null}
          onSelect={(v) => router.push(v as never)}
          onClose={() => setToolsOpen(false)}
          testID="magazzino-tools"
        />

        {filtersOpen ? null : <VoiceFab bottom={bottomChrome + 16} />}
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

function QuickButton({ icon, label, onPress, testID, highlight, grow }: { icon: React.ComponentProps<typeof MaterialCommunityIcons>["name"]; label: string; onPress: () => void; testID: string; highlight?: boolean; grow?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.quick, grow && { flex: 1, maxWidth: undefined }, highlight && { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary }]} testID={testID} accessibilityRole="button" accessibilityLabel={label}>
      <MaterialCommunityIcons name={icon} size={22} color={highlight ? colors.onBrandPrimary : colors.onSurface} />
      <Text style={[styles.quickText, { color: highlight ? colors.onBrandPrimary : colors.onSurface }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function PartCard({ part, view, onPress, onRestock, onUse, onMove }: { part: Part; view: View_; onPress: () => void; onRestock: () => void; onUse: () => void; onMove: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { minStock } = usePrefs();
  const low = isLow(part, minStock);
  const effMin = part.min_stock > 0 ? part.min_stock : minStock;
  const ratio = effMin > 0 ? part.quantity / Math.max(effMin * 2, part.quantity, 1) : part.quantity > 0 ? 1 : 0;
  const tone = low ? (part.quantity <= 0 ? "error" : "warning") : "success";
  if (view === "compact") {
    // lista compatta: una riga per articolo, foto piccola e quantità a portata di pollice
    return (
      <View style={styles.compact} testID={`part-card-${part.id}`}>
        <PartPhotoButton part={part} />
        <Pressable onPress={onPress} style={{ flex: 1 }} testID={`part-edit-${part.id}`}>
          <Text style={styles.compactName} numberOfLines={1}>{part.name}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {part.code ? `${part.code} · ` : ""}
            {priceLabel(part)}
            {low ? (part.quantity <= 0 ? " · ESAURITO" : " · SOTTO SCORTA") : ""}
          </Text>
        </Pressable>
        {part.vehicle_id ? null : <IconButton icon="van-utility" onPress={onMove} testID={`part-tovan-${part.id}`} />}
        <IconButton icon="minus-circle" onPress={onUse} testID={`part-use-${part.id}`} />
        <Text style={[styles.compactQty, { color: low ? colors.error : colors.onSurface }]} testID={`part-qty-${part.id}`}>{part.quantity}</Text>
        <IconButton icon="plus-circle" onPress={onRestock} testID={`part-restock-${part.id}`} tone="brand" />
      </View>
    );
  }
  return (
    <View style={styles.card} testID={`part-card-${part.id}`}>
      <View style={styles.rowTop}>
        {view === "nophoto" ? null : <PartPhotoButton part={part} size="lg" />}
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
        <Text style={styles.minLabel}>min. {part.min_stock || minStock}</Text>
      </View>
      <View style={styles.rowTop}>
        <Text style={styles.price} testID={`part-price-${part.id}`}>{priceLabel(part)}</Text>
        <View style={styles.actions}>
          <IconButton icon="pencil" onPress={onPress} testID={`part-edit-${part.id}`} />
          {part.vehicle_id ? (
            <IconButton icon="swap-horizontal" onPress={onMove} testID={`part-transfer-${part.id}`} />
          ) : (
            <Button label="→ Furgone" size="sm" variant="secondary" onPress={onMove} disabled={part.quantity <= 0} testID={`part-tovan-${part.id}`} />
          )}
          <IconButton icon="minus-circle" onPress={onUse} testID={`part-use-${part.id}`} />
          <IconButton icon="plus-circle" onPress={onRestock} testID={`part-restock-${part.id}`} tone="brand" />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  top: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xs },
  titleLine: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: spacing.md },
  screenTitle: { fontFamily: fonts.displayBold, fontSize: 26, color: colors.onSurface },
  count: { flexShrink: 1, color: colors.muted, fontSize: fontSizes.sm },
  searchRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  searchBox: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  clearBtn: { width: 44, height: 48, alignItems: "center", justifyContent: "center" },
  quick: { minHeight: 48, minWidth: 48, paddingHorizontal: spacing.md, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, maxWidth: 210 },
  quickText: { fontSize: fontSizes.sm, fontWeight: "700", flexShrink: 1 },
  segment: { flexDirection: "row", gap: spacing.xs, padding: 4, borderRadius: 16, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  segBtn: { flex: 1, minHeight: 48, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingHorizontal: spacing.sm },
  segText: { fontSize: fontSizes.base, fontWeight: "700" },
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
  toolRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  viewSeg: { flexDirection: "row", gap: 4, padding: 3, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  viewBtn: { minHeight: 44, minWidth: 48, paddingHorizontal: spacing.sm, borderRadius: 11, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  filterBox: { gap: spacing.sm, padding: spacing.md, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  filterLabel: { color: colors.onSurface, fontSize: fontSizes.sm, fontWeight: "700" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  link: { fontSize: fontSizes.sm, fontWeight: "700" },
  resetBtn: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: spacing.xs },
  compact: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  compactName: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  compactQty: { minWidth: 32, textAlign: "center", fontFamily: fonts.displayBold, fontSize: 22 },
}));
