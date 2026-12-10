// Listino fornitore (PDF o foto): aggiorna i prezzi di acquisto degli articoli già in magazzino; i codici nuovi solo su conferma.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { authHeaders, readError } from "@/src/lib/files";
import { CATEGORY_LABELS, eur, parseImporto } from "@/src/lib/format";
import type { Supplier } from "@/src/lib/types";
import { uploadForm } from "@/src/utils/upload";
import { safeBack } from "@/src/navigation";
import { PhotoSource, type PickedFile } from "@/src/components/photo-source";
import { OnlinePrices } from "@/src/components/online-prices";
import { Badge, Button, Card, Chip, ConfirmDialog, Header, IconButton, Input, MaterialCommunityIcons, Screen, SelectSheet } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface Row {
  key: string;
  code: string;
  description: string;
  price: number;
  category: string;
  matches: { id: string; name: string; warehouse: string; purchase_price: number; via: "main" | "alt" }[];
}
interface Read {
  supplier: string;
  prices_include_vat: boolean | null;
  vat_pct: number;
  rows: Row[];
}

export default function ListinoRoute() {
  return (
    <Protected>
      <Listino />
    </Protected>
  );
}

function Listino() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Read | null>(null);
  const [supplier, setSupplier] = useState("");
  const [inclVat, setInclVat] = useState<boolean | null>(null);
  const [vat, setVat] = useState("22");
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [showAllNew, setShowAllNew] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [supplierPicker, setSupplierPicker] = useState(false);
  const suppliersQ = useQuery({ queryKey: ["suppliers"], queryFn: () => api.get<Supplier[]>("/api/suppliers") });

  const read = async (file: PickedFile) => {
    setBusy(true);
    setError(null);
    try {
      const r = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/parts/pricelist`, { headers: await authHeaders(), files: { file } });
      if (!r.ok) throw new Error(await readError(r, "Listino non letto"));
      const d: Read = await r.json();
      setData(d);
      if (!supplier.trim()) setSupplier(d.supplier);
      setInclVat(d.prices_include_vat);
      setVat(String(d.vat_pct).replace(".", ","));
      setOn(Object.fromEntries(d.rows.map((x) => [x.key, x.matches.some((m) => m.via === "main")])));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Listino non letto");
    } finally {
      setBusy(false);
    }
  };

  const vatPct = parseImporto(vat);
  const netOf = (price: number) => (inclVat ? price / (1 + (vatPct || 0) / 100) : price);
  const known = data?.rows.filter((r) => r.matches.some((m) => m.via === "main")) ?? [];
  const altOnly = data?.rows.filter((r) => r.matches.length && !r.matches.some((m) => m.via === "main")) ?? [];
  const unknown = data?.rows.filter((r) => !r.matches.length) ?? [];
  const selKnown = [...known, ...altOnly].filter((r) => on[r.key]);
  const selNew = unknown.filter((r) => on[r.key]);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const apply = useMutation({
    mutationFn: () =>
      api.post<{ updated: number; unchanged: number; created: number }>("/api/parts/pricelist/apply", {
        supplier: supplier.trim(),
        prices_include_vat: !!inclVat,
        vat_pct: vatPct,
        rows: [...selKnown, ...selNew].map((r) => ({
          code: r.code,
          description: r.description,
          price: r.price,
          create: !r.matches.length,
          alt: altOnly.includes(r),
          category: r.category,
        })),
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      queryClient.invalidateQueries({ queryKey: ["prices"] });
      toast.show(`Listino applicato: ${plural(r.updated, "prezzo aggiornato", "prezzi aggiornati")}, ${plural(r.unchanged, "invariato", "invariati")}, ${plural(r.created, "nuovo articolo", "nuovi articoli")}`);
      safeBack(router);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });

  const submit = () => {
    if (inclVat === null) return setError("Indica se i prezzi del listino sono IVA esclusa o IVA inclusa");
    if (isNaN(vatPct) || vatPct < 0 || vatPct > 30) return setError("Aliquota IVA non valida");
    if (!selKnown.length && !selNew.length) return setError("Seleziona almeno una riga");
    setError(null);
    if (selNew.length) setConfirmNew(true);
    else apply.mutate();
  };

  const newShown = showAllNew ? unknown : unknown.slice(0, 20);

  return (
    <Screen testID="pricelist-screen">
      <Header
        title="Listino fornitore"
        subtitle={data ? `${plural(known.length + altOnly.length, "articolo trovato", "articoli trovati")} · ${plural(unknown.length, "codice nuovo", "codici nuovi")}` : "Aggiorna i prezzi di acquisto"}
        onBack={() => (data ? setData(null) : safeBack(router))}
      />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + (data ? 200 : 40) }} bottomOffset={data ? 200 : 24} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Input label="Fornitore" testID="pricelist-supplier-input" value={supplier} onChangeText={setSupplier} placeholder="Es. Mattiello Parts SRLS" />
          </View>
          <IconButton icon="truck-delivery-outline" tone="brand" onPress={() => setSupplierPicker(true)} testID="pricelist-supplier-picker-button" />
        </View>

        {!data ? (
          <>
            <OnlinePrices />
            <Card style={{ gap: spacing.sm }}>
              <MaterialCommunityIcons name="file-table-outline" size={32} color={colors.brandPrimary} />
              <Text style={styles.name}>Carica il listino in PDF o fotografalo</Text>
              <Text style={styles.sub}>
                Leggo codice, descrizione e prezzo e li confronto con il magazzino, anche con i codici alternativi. Aggiorno solo i prezzi di acquisto: le giacenze non cambiano.
              </Text>
            </Card>
            {busy ? (
              <View style={styles.busy} testID="pricelist-busy">
                <ActivityIndicator color={colors.brandPrimary} size="large" />
                <Text style={styles.name}>Sto leggendo il listino…</Text>
                <Text style={styles.sub}>Per i listini lunghi può servire anche un minuto</Text>
              </View>
            ) : (
              <PhotoSource onPick={read} pdf reason="Serve la fotocamera per fotografare il listino del fornitore." prefix="pricelist" />
            )}
          </>
        ) : (
          <>
            <Card style={{ gap: spacing.sm }} testID="pricelist-vat-card">
              <Text style={styles.label}>I prezzi del listino sono…</Text>
              {data.prices_include_vat === null ? (
                <Text style={[styles.sub, { color: colors.warning }]} testID="pricelist-vat-unknown">
                  Nel listino non è indicato: scegli tu.
                </Text>
              ) : null}
              <View style={styles.chips}>
                <Chip label="IVA esclusa" selected={inclVat === false} onPress={() => setInclVat(false)} testID="pricelist-vat-excluded" />
                <Chip label="IVA inclusa" selected={inclVat === true} onPress={() => setInclVat(true)} testID="pricelist-vat-included" />
              </View>
              <Input label="Aliquota IVA (%)" testID="pricelist-vat-pct" value={vat} onChangeText={setVat} keyboardType="decimal-pad" />
            </Card>

            <Text style={styles.label}>Già in magazzino · aggiorno il prezzo di acquisto</Text>
            {known.length === 0 && altOnly.length === 0 ? <Text style={styles.sub}>Nessun codice del listino è presente in magazzino.</Text> : null}
            {[...known, ...altOnly].map((r, i) => {
              const net = netOf(r.price);
              const isAlt = altOnly.includes(r);
              const shown = r.matches.filter((m) => (isAlt ? m.via === "alt" : m.via === "main"));
              const skipped = isAlt ? 0 : r.matches.length - shown.length;
              const old = shown[0].purchase_price;
              return (
                <View key={r.key} style={{ gap: spacing.sm }}>
                {isAlt && i === known.length ? (
                  <Text style={styles.label} testID="pricelist-alt-title">
                    Solo come codice alternativo · spunta per aggiornare anche questi
                  </Text>
                ) : null}
                <Pressable onPress={() => setOn((s) => ({ ...s, [r.key]: !s[r.key] }))} testID={`pricelist-row-${r.key}`}>
                  <Card style={{ ...styles.row, opacity: on[r.key] ? 1 : 0.5 }}>
                    <MaterialCommunityIcons name={on[r.key] ? "checkbox-marked" : "checkbox-blank-outline"} size={24} color={on[r.key] ? colors.brandPrimary : colors.muted} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.code}>{r.code}</Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {shown.map((m) => `${m.name} (${m.warehouse})`).join(" · ")}
                      </Text>
                      {skipped ? (
                        <Text style={styles.sub} testID={`pricelist-row-skipped-${r.key}`}>
                          {plural(skipped, "articolo con questo codice alternativo resta invariato", "articoli con questo codice alternativo restano invariati")}
                        </Text>
                      ) : null}
                      <Text style={styles.sub}>
                        {eur(old)} → <Text style={{ color: Math.round(net * 100) === Math.round(old * 100) ? colors.muted : net > old ? colors.error : colors.success, fontWeight: "700" }}>{eur(net)}</Text> netto
                      </Text>
                    </View>
                  </Card>
                </Pressable>
                </View>
              );
            })}

            {unknown.length ? (
              <>
                <View style={styles.titleRow}>
                  <Text style={[styles.label, { flex: 1 }]}>Codici non in magazzino · li ignoro</Text>
                  <Button
                    label={selNew.length === unknown.length ? "Nessuno" : "Crea tutti"}
                    size="sm"
                    variant="secondary"
                    onPress={() => setOn((s) => ({ ...s, ...Object.fromEntries(unknown.map((r) => [r.key, selNew.length !== unknown.length])) }))}
                    testID="pricelist-new-toggle-all"
                  />
                </View>
                <Text style={styles.sub}>Spunta quelli da creare come nuovi articoli (quantità 0).</Text>
                {newShown.map((r) => (
                  <Pressable key={r.key} onPress={() => setOn((s) => ({ ...s, [r.key]: !s[r.key] }))} testID={`pricelist-new-${r.key}`}>
                    <Card style={{ ...styles.row, opacity: on[r.key] ? 1 : 0.6 }}>
                      <MaterialCommunityIcons name={on[r.key] ? "checkbox-marked" : "checkbox-blank-outline"} size={24} color={on[r.key] ? colors.brandPrimary : colors.muted} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.code}>{r.code}</Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {r.description || "Senza descrizione"} · {CATEGORY_LABELS[r.category] ?? r.category}
                        </Text>
                      </View>
                      {on[r.key] ? <Badge label="Nuovo" tone="brand" /> : null}
                      <Text style={styles.price}>{eur(netOf(r.price))}</Text>
                    </Card>
                  </Pressable>
                ))}
                {unknown.length > 20 ? (
                  <Button label={showAllNew ? "Mostra meno" : `Mostra tutti (${unknown.length})`} variant="ghost" size="sm" onPress={() => setShowAllNew((v) => !v)} testID="pricelist-new-show-all" />
                ) : null}
              </>
            ) : null}
          </>
        )}
        {error && !data ? (
          <Text style={styles.error} testID="pricelist-error">
            {error}
          </Text>
        ) : null}
      </KeyboardAwareScrollView>

      {data ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md, backgroundColor: colors.surfaceSecondary, borderTopColor: colors.border }]}>
          {error ? (
            <Text style={styles.error} testID="pricelist-error">
              {error}
            </Text>
          ) : null}
          <Button
            label={`Aggiorna ${plural(selKnown.length, "prezzo", "prezzi")}${selNew.length ? ` + crea ${selNew.length}` : ""}`}
            icon="check"
            onPress={submit}
            loading={apply.isPending}
            testID="pricelist-apply-button"
          />
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirmNew}
        title={`Creare ${plural(selNew.length, "nuovo articolo", "nuovi articoli")}?`}
        message={`Li aggiungo al magazzino officina con quantità 0 e prezzo di acquisto dal listino${supplier.trim() ? ` di ${supplier.trim()}` : ""}.`}
        confirmLabel="Crea e aggiorna"
        destructive={false}
        onConfirm={() => {
          setConfirmNew(false);
          apply.mutate();
        }}
        onCancel={() => setConfirmNew(false)}
        loading={apply.isPending}
      />
      <SelectSheet
        visible={supplierPicker}
        title="Scegli fornitore"
        options={(suppliersQ.data ?? []).map((s) => ({ value: s.name, label: s.name }))}
        value={supplier || null}
        onSelect={setSupplier}
        onClose={() => setSupplierPicker(false)}
        testID="pricelist-supplier-picker"
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  code: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  price: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  busy: { alignItems: "center", gap: spacing.sm, padding: spacing.xl },
  error: { color: colors.error, fontSize: fontSizes.sm },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, padding: spacing.lg, gap: spacing.sm, borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
}));
