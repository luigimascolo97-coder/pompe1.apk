import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { CATEGORY_LABELS, parseImporto } from "@/src/lib/format";
import type { Part, Supplier } from "@/src/lib/types";
import { Button, Chip, ConfirmDialog, Header, IconButton, Input, LoadingView, Screen, SelectSheet } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { TransferSheet } from "@/src/components/transfer-sheet";
import { CopyPartSheet } from "@/src/components/copy-part";
import { PriceHistorySection } from "@/src/components/price-history";
import { EquivalentsSection } from "@/src/components/equivalents";
import { makeStyles, spacing, useTheme } from "@/src/theme";

const CATEGORIES = ["pompe", "pompette", "iniettori", "polverizzatori", "testine", "dischi_camme", "pistoni_anticipo", "filtri", "ricambi"];
const CODE_LABELS = ["Bosch", "Compatibile", "Delphi", "Denso", "Stanadyne", "F.lli Bosio", "Firad", "Seven Diesel SpA", "Listini OE", "OEM"];

interface PartFormState {
  name: string;
  code: string;
  alt_codes: { code: string; label: string }[];
  category: string;
  quantity: string;
  min_stock: string;
  purchase_price: string;
  sale_price: string;
  supplier: string;
  location: string;
}

const emptyForm = (): PartFormState => ({
  name: "",
  code: "",
  alt_codes: [],
  category: "ricambi",
  quantity: "",
  min_stock: "",
  purchase_price: "",
  sale_price: "",
  supplier: "",
  location: "",
});

export default function RicambioRoute() {
  return (
    <Protected>
      <RicambioScreen />
    </Protected>
  );
}

function RicambioScreen() {
  const { id, vehicle, code: preCode, name: preName } = useLocalSearchParams<{ id: string; vehicle?: string; code?: string; name?: string }>();
  const isNew = !id || id === "nuova";
  const router = useRouter();
  const isAdminUser = useAuth().user?.role === "admin";
  const toast = useToast();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const { colors } = useTheme();

  const [form, setForm] = useState<PartFormState>(() => ({ ...emptyForm(), code: preCode ?? "", name: preName ?? "" }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmChange, setConfirmChange] = useState<string | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [supplierPicker, setSupplierPicker] = useState(false);
  const [labelPicker, setLabelPicker] = useState<number | null>(null);
  const suppliersQ = useQuery({ queryKey: ["suppliers"], queryFn: () => api.get<Supplier[]>("/api/suppliers") });

  const partQ = useQuery({ queryKey: ["part", id], queryFn: () => api.get<Part>(`/api/parts/${id}`), enabled: !isNew });

  useEffect(() => {
    if (partQ.data) {
      const p = partQ.data;
      setForm({
        name: p.name ?? "",
        code: p.code ?? "",
        alt_codes: p.alt_codes ?? [],
        category: p.category ?? "ricambi",
        quantity: String(p.quantity ?? 0),
        min_stock: String(p.min_stock ?? 0),
        purchase_price: p.purchase_price ? String(p.purchase_price) : "",
        sale_price: p.sale_price ? String(p.sale_price) : "",
        supplier: p.supplier ?? "",
        location: p.location ?? "",
      });
    }
  }, [partQ.data]);

  const set = <K extends keyof PartFormState>(key: K, value: PartFormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        alt_codes: form.alt_codes.filter((c) => c.code.trim()).map((c) => ({ code: c.code.trim().toUpperCase(), label: c.label.trim() })),
        category: form.category,
        quantity: parseImporto(form.quantity) || 0,
        min_stock: parseImporto(form.min_stock) || 0,
        purchase_price: parseImporto(form.purchase_price) || 0,
        sale_price: parseImporto(form.sale_price) || 0,
        supplier: form.supplier.trim(),
        location: form.location.trim(),
        ...(isNew && vehicle ? { vehicle_id: vehicle } : {}),
      };
      return isNew ? api.post<Part>("/api/parts", payload) : api.patch<Part>(`/api/parts/${id}`, payload);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries();
      const r = res as Part & { merged?: boolean; workshop_note?: string };
      if (r.merged) toast.show("Prodotto già presente in officina: ho aggiornato la scheda esistente");
      else if (r.workshop_note) toast.show(`${isNew ? "Aggiunto al furgone" : "Ricambio aggiornato"}. ${r.workshop_note}`);
      else if (isNew && vehicle) toast.show("Aggiunto al furgone e scaricato dall'officina");
      else toast.show(isNew ? "Ricambio aggiunto al magazzino" : "Ricambio aggiornato");
      safeBack(router);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore di salvataggio", "error"),
  });

  const del = useMutation({
    mutationFn: () => api.delete(`/api/parts/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Ricambio eliminato");
      safeBack(router);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "Il nome è obbligatorio";
    const qty = parseImporto(form.quantity || "0");
    if (isNaN(qty) || qty < 0) errs.quantity = "Quantità non valida";
    const min = parseImporto(form.min_stock || "0");
    if (isNaN(min) || min < 0) errs.min_stock = "Valore non valido";
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    const o = partQ.data;
    const changed = o && !isNew
      ? [
          (parseImporto(form.quantity) || 0) !== o.quantity ? `giacenza ${o.quantity} → ${parseImporto(form.quantity) || 0}` : "",
          (parseImporto(form.purchase_price) || 0) !== (o.purchase_price || 0) ? `acquisto € ${o.purchase_price || 0} → € ${parseImporto(form.purchase_price) || 0}` : "",
          (parseImporto(form.sale_price) || 0) !== (o.sale_price || 0) ? `vendita € ${o.sale_price || 0} → € ${parseImporto(form.sale_price) || 0}` : "",
        ].filter(Boolean)
      : [];
    if (changed.length) setConfirmChange(changed.join("\n"));
    else save.mutate();
  };

  return (
    <Screen testID="ricambio-form-screen">
      <Header
        title={isNew ? "Nuovo ricambio" : "Ricambio"}
        subtitle={isNew ? (vehicle ? "Magazzino del mezzo" : "Magazzino officina") : undefined}
        onBack={() => safeBack(router)}
        right={isNew || !isAdminUser ? undefined : <IconButton icon="trash-can-outline" onPress={() => setConfirmDelete(true)} tone="danger" testID="ricambio-delete-button" />}
      />

      {partQ.isLoading && !isNew ? (
        <LoadingView />
      ) : (
        <>
          <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={90} keyboardShouldPersistTaps="handled">
            {isNew ? (
              <Text style={{ color: colors.muted, fontSize: 13 }} testID="ricambio-wh-hint">
                {vehicle
                  ? "Furgone: solo i ricambi per i lavori esterni. Il pezzo compare anche in Officina e le quantità caricate vengono scaricate da lì."
                  : "Officina: inventario completo. Se il prodotto esiste già (stesso codice o nome) aggiorno quella scheda. Non finisce sul furgone da solo."}
              </Text>
            ) : null}
            <Input label="Nome ricambio *" testID="ricambio-input-nome" value={form.name} onChangeText={(v) => set("name", v)} placeholder="Es. Iniettore Bosch 0445110…" error={errors.name} />
            <Input label="Codice principale (es. Bosch)" testID="ricambio-input-codice" value={form.code} onChangeText={(v) => set("code", v)} autoCapitalize="characters" placeholder="0 445 110 071" />
            <View style={{ gap: spacing.sm }} testID="ricambio-altri-codici">
              <Text style={styles.label}>Altri codici (compatibili, altre marche)</Text>
              {form.alt_codes.map((c, i) => (
                <View key={i} style={{ gap: spacing.xs }}>
                  <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" }}>
                    <View style={{ flex: 1 }}>
                      <Input
                        testID={`ricambio-altcode-${i}`}
                        value={c.code}
                        onChangeText={(v) => set("alt_codes", form.alt_codes.map((x, j) => (j === i ? { ...x, code: v } : x)))}
                        autoCapitalize="characters"
                        placeholder="Codice"
                      />
                    </View>
                    <IconButton icon="close" tone="danger" onPress={() => set("alt_codes", form.alt_codes.filter((_, j) => j !== i))} testID={`ricambio-altcode-remove-${i}`} />
                  </View>
                  <Button
                    label={c.label ? `Marca: ${c.label}` : "Scegli marca"}
                    icon="tag-outline"
                    variant="secondary"
                    size="sm"
                    onPress={() => setLabelPicker(i)}
                    testID={`ricambio-altcode-label-${i}`}
                  />
                </View>
              ))}
              {form.alt_codes.length < 15 ? (
                <Button label="Aggiungi codice" icon="plus" variant="secondary" size="sm" onPress={() => set("alt_codes", [...form.alt_codes, { code: "", label: "Compatibile" }])} testID="ricambio-altcode-add" />
              ) : null}
            </View>

            <View>
              <Text style={styles.label}>Categoria</Text>
              <View style={styles.chipWrap}>
                {CATEGORIES.map((c) => (
                  <Chip key={c} label={CATEGORY_LABELS[c]} selected={form.category === c} onPress={() => set("category", c)} testID={`ricambio-categoria-${c}`} />
                ))}
              </View>
            </View>

            <Input label="Quantità in giacenza" testID="ricambio-input-quantita" value={form.quantity} onChangeText={(v) => set("quantity", v)} keyboardType="decimal-pad" placeholder="0" error={errors.quantity} />
            <Input label="Scorta minima (avviso quando la giacenza arriva a questa soglia)" testID="ricambio-input-minima" value={form.min_stock} onChangeText={(v) => set("min_stock", v)} keyboardType="decimal-pad" placeholder="0" error={errors.min_stock} />
            <Input label="Prezzo di acquisto (€)" testID="ricambio-input-acquisto" value={form.purchase_price} onChangeText={(v) => set("purchase_price", v)} keyboardType="decimal-pad" placeholder="0,00" />
            {partQ.data?.purchase_price_vat ? (
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: -8 }} testID="ricambio-acquisto-iva">
                Con IVA: € {partQ.data.purchase_price_vat.toFixed(2).replace(".", ",")} (ultimo documento scansionato)
              </Text>
            ) : null}
            <Input label="Prezzo di vendita (€)" testID="ricambio-input-vendita" value={form.sale_price} onChangeText={(v) => set("sale_price", v)} keyboardType="decimal-pad" placeholder="0,00" />
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Input label="Fornitore" testID="ricambio-input-fornitore" value={form.supplier} onChangeText={(v) => set("supplier", v)} placeholder="Es. Bosch Diesel Center" />
              </View>
              <IconButton icon="truck-delivery-outline" tone="brand" onPress={() => setSupplierPicker(true)} testID="ricambio-supplier-picker-button" />
            </View>
            <Input label="Scaffale / Posizione" testID="ricambio-input-scaffale" value={form.location} onChangeText={(v) => set("location", v)} placeholder="Es. Scaffale A3" />

            {!isNew && partQ.data ? <EquivalentsSection part={partQ.data} /> : null}
            {!isNew && partQ.data && !partQ.data.vehicle_id ? <PriceHistorySection part={partQ.data} /> : null}
            {!isNew && partQ.data ? (
              <Button label="Copia articolo" icon="content-copy" variant="secondary" onPress={() => setCopyOpen(true)} full testID="ricambio-copy-button" />
            ) : null}
            {!isNew && partQ.data ? (
              <Button
                label="Storico movimenti"
                icon="history"
                variant="secondary"
                onPress={() => router.push(`/movimenti?part=${id}`)}
                full
                testID="ricambio-history-button"
              />
            ) : null}
            {!isNew && partQ.data ? (
              <Button
                label={partQ.data.vehicle_id ? "Sposta in officina o altro mezzo" : "Carica sul furgone"}
                icon="swap-horizontal"
                variant="secondary"
                onPress={() => setTransfer(true)}
                full
                testID="ricambio-transfer-button"
              />
            ) : null}
            <View style={{ height: 120 + insets.bottom }} />
          </KeyboardAwareScrollView>

          <KeyboardStickyView style={styles.sticky} offset={{ closed: 0, opened: -12 }}>
            <Button label={isNew ? "Aggiungi al magazzino" : "Salva modifiche"} onPress={submit} loading={save.isPending} full testID="ricambio-save-button" />
          </KeyboardStickyView>
        </>
      )}

      <TransferSheet part={transfer ? partQ.data ?? null : null} onClose={() => setTransfer(false)} />
      {partQ.data ? <CopyPartSheet part={partQ.data} visible={copyOpen} onClose={() => setCopyOpen(false)} /> : null}
      <SelectSheet
        visible={supplierPicker}
        title="Scegli fornitore"
        options={(suppliersQ.data ?? []).map((s) => ({ value: s.name, label: s.name, sub: [s.contact, s.phone].filter(Boolean).join(" · ") || undefined }))}
        value={form.supplier || null}
        onSelect={(v) => set("supplier", v)}
        onClose={() => setSupplierPicker(false)}
        testID="ricambio-supplier-picker"
      />
      <SelectSheet
        visible={labelPicker !== null}
        title="Marca del codice"
        options={CODE_LABELS.map((l) => ({ value: l, label: l }))}
        value={labelPicker !== null ? form.alt_codes[labelPicker]?.label || null : null}
        onSelect={(v) => set("alt_codes", form.alt_codes.map((x, j) => (j === labelPicker ? { ...x, label: v } : x)))}
        onClose={() => setLabelPicker(null)}
        testID="ricambio-altcode-label-picker"
      />
      <ConfirmDialog
        visible={!!confirmChange}
        title="Confermi le modifiche?"
        message={`Stai cambiando:\n${confirmChange ?? ""}\nResta scritto nel registro attività.`}
        confirmLabel="Conferma"
        destructive={false}
        onConfirm={() => {
          setConfirmChange(null);
          save.mutate();
        }}
        onCancel={() => setConfirmChange(null)}
      />
      <ConfirmDialog
        visible={confirmDelete}
        title="Eliminare il ricambio?"
        message="Il ricambio verrà rimosso dal magazzino."
        onConfirm={() => del.mutate()}
        onCancel={() => setConfirmDelete(false)}
        loading={del.isPending}
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.md },
  label: { fontSize: 12, color: colors.muted, marginBottom: 6, fontWeight: "600" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
}));
