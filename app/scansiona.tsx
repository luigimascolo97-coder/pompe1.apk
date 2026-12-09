import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { authHeaders, readError } from "@/src/lib/files";
import { eur, fmtDate, parseImporto } from "@/src/lib/format";
import type { Vehicle } from "@/src/lib/types";
import { uploadForm } from "@/src/utils/upload";
import { safeBack } from "@/src/navigation";
import { PriceSuggestionDialog, type PriceSuggestion } from "@/src/components/price-suggestion";
import { Badge, Button, Card, Chip, Header, Input, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface ScanRow {
  key: string;
  code: string;
  description: string;
  quantity: number;
  list_price: number;
  discount_pct: number;
  vat_pct: number;
  net_price: number;
  vat_price: number;
  category: string;
  match: { id: string; name: string; quantity: number; purchase_price: number; sale_price: number } | null;
}
interface ScanResult {
  supplier: string;
  doc_number: string;
  doc_date: string | null;
  rows: ScanRow[];
  duplicate: boolean;
  duplicate_date: string | null;
}
interface RowState {
  on: boolean;
  name: string;
  qty: string;
  net: string;
  vat: string;
  sale: string;
  category: string;
}

const CATEGORIES: [string, string][] = [
  ["pompe", "Pompe"],
  ["pompette", "Pompette"],
  ["iniettori", "Iniettori"],
  ["polverizzatori", "Polverizzatori"],
  ["testine", "Testine"],
  ["dischi_camme", "Dischi a camme"],
  ["pistoni_anticipo", "Pistoni anticipo dinamico"],
  ["filtri", "Filtri"],
  ["ricambi", "Ricambi"],
];
const dec = (n: number) => String(n).replace(".", ",");
const withMarkup = (net: number, pct: number) => dec(Math.round(net * (1 + pct / 100) * 100) / 100);

export default function ScansionaRoute() {
  return (
    <Protected>
      <Scansiona />
    </Protected>
  );
}

function Scansiona() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ warehouse?: string }>();
  const [dest, setDest] = useState(params.warehouse && params.warehouse !== "officina" ? params.warehouse : "officina");
  const [markup, setMarkup] = useState("40");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gate, setGate] = useState<"explain" | "blocked" | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [supplier, setSupplier] = useState("");
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [suggestions, setSuggestions] = useState<PriceSuggestion[]>([]);

  const vehicles = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const pct = () => {
    const n = parseImporto(markup);
    return isNaN(n) || n < 0 ? 0 : n;
  };

  const read = async (file: { uri: string; name: string; mimeType: string }) => {
    setBusy(true);
    setError(null);
    try {
      const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/parts/scan`, {
        headers: await authHeaders(),
        fields: { vehicle_id: dest === "officina" ? "" : dest },
        files: { file },
      });
      if (!res.ok) throw new Error(await readError(res, "Documento non letto"));
      const d: ScanResult = await res.json();
      const m = pct();
      setScan(d);
      setSupplier(d.supplier);
      setRows(
        Object.fromEntries(
          d.rows.map((r) => [
            r.key,
            { on: true, name: r.match?.name ?? r.description, qty: dec(r.quantity), net: dec(r.net_price), vat: dec(r.vat_price), sale: withMarkup(r.net_price, m), category: r.category },
          ]),
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Documento non letto");
    } finally {
      setBusy(false);
    }
  };

  const openCamera = async () => {
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!r.canceled && r.assets[0]) read({ uri: r.assets[0].uri, name: r.assets[0].fileName || "documento.jpg", mimeType: r.assets[0].mimeType || "image/jpeg" });
  };
  const takePhoto = async () => {
    const perm = await ImagePicker.getCameraPermissionsAsync();
    if (perm.granted) return openCamera();
    setGate(perm.canAskAgain ? "explain" : "blocked");
  };
  const askCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.granted) {
      setGate(null);
      return openCamera();
    }
    setGate(perm.canAskAgain ? "explain" : "blocked");
  };
  const fromLibrary = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!r.canceled && r.assets[0]) read({ uri: r.assets[0].uri, name: r.assets[0].fileName || "documento.jpg", mimeType: r.assets[0].mimeType || "image/jpeg" });
  };
  const fromPdf = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: false });
    if (!r.canceled && r.assets[0]) read({ uri: r.assets[0].uri, name: r.assets[0].name || "documento.pdf", mimeType: "application/pdf" });
  };

  const setRow = (key: string, patch: Partial<RowState>) => {
    setRows((s) => ({ ...s, [key]: { ...s[key], ...patch } }));
    setError(null);
  };
  const applyMarkup = (v: string) => {
    setMarkup(v);
    const n = parseImporto(v);
    if (!scan || isNaN(n) || n < 0) return;
    setRows((s) => {
      const next = { ...s };
      for (const r of scan.rows) if (!r.match) next[r.key] = { ...next[r.key], sale: withMarkup(parseImporto(next[r.key].net) || 0, n) };
      return next;
    });
  };

  const selected = scan ? scan.rows.filter((r) => rows[r.key]?.on) : [];
  const total = selected.reduce((a, r) => a + (parseImporto(rows[r.key].qty) || 0) * (parseImporto(rows[r.key].vat) || 0), 0);

  const apply = useMutation({
    mutationFn: () =>
      api.post<{ updated: number; created: number; price_suggestions: PriceSuggestion[] }>("/api/parts/scan/apply", {
        vehicle_id: dest === "officina" ? null : dest,
        supplier: supplier.trim(),
        scanned_supplier: scan?.supplier ?? "",
        doc_number: scan?.doc_number ?? "",
        doc_date: scan?.doc_date ?? null,
        rows: selected.map((r) => {
          const s = rows[r.key];
          return {
            part_id: r.match?.id ?? null,
            code: r.code,
            name: s.name.trim(),
            category: s.category,
            quantity: parseImporto(s.qty),
            net_price: parseImporto(s.net),
            vat_price: parseImporto(s.vat) || 0,
            sale_price: r.match ? 0 : parseImporto(s.sale) || 0,
          };
        }),
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.show(`Magazzino aggiornato: ${r.updated} aggiornati, ${r.created} nuovi`);
      if (r.price_suggestions.length) setSuggestions(r.price_suggestions);
      else safeBack(router);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const submit = () => {
    if (!selected.length) return setError("Seleziona almeno una riga");
    for (const r of selected) {
      const s = rows[r.key];
      if (!s.name.trim()) return setError(`Manca la descrizione per il codice ${r.code || "senza codice"}`);
      if (!(parseImporto(s.qty) > 0)) return setError(`Quantità non valida per ${s.name}`);
      if (isNaN(parseImporto(s.net)) || parseImporto(s.net) < 0) return setError(`Prezzo non valido per ${s.name}`);
    }
    apply.mutate();
  };

  const destName = dest === "officina" ? "Officina" : (vehicles.data?.find((v) => v.id === dest)?.name ?? "Furgone");

  return (
    <Screen testID="scan-screen">
      <Header title="Scansiona documento" subtitle={scan ? `${selected.length} di ${scan.rows.length} righe · ${destName}` : "Bolla, fattura o corrispettivo del fornitore"} onBack={() => (scan ? setScan(null) : safeBack(router))} />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + (scan ? 220 : 40) }} bottomOffset={scan ? 220 : 24} keyboardShouldPersistTaps="handled">
        {!scan ? (
          <>
            <Text style={styles.label}>Carica in</Text>
            <View style={styles.chips}>
              {(vehicles.data ?? []).map((v) => (
                <Chip key={v.id} label={v.name} selected={dest === v.id} onPress={() => setDest(v.id)} testID={`scan-dest-${v.id}`} />
              ))}
              <Chip label="Officina" selected={dest === "officina"} onPress={() => setDest("officina")} testID="scan-dest-officina" />
            </View>
            <Input label="Ricarico sui nuovi articoli (%)" testID="scan-markup-input" value={markup} onChangeText={setMarkup} keyboardType="decimal-pad" />
            <Card style={{ gap: spacing.sm }}>
              <MaterialCommunityIcons name="file-document-outline" size={32} color={colors.brandPrimary} />
              <Text style={styles.name}>Fotografa il documento ben dritto e con buona luce</Text>
              <Text style={styles.sub}>Leggo codice, descrizione, quantità, prezzo, sconto e IVA. Prima di salvare controlli tu ogni riga.</Text>
            </Card>
            {busy ? (
              <View style={styles.busy} testID="scan-busy">
                <ActivityIndicator color={colors.brandPrimary} size="large" />
                <Text style={styles.name}>Sto leggendo il documento…</Text>
                <Text style={styles.sub}>Di solito servono circa 20 secondi</Text>
              </View>
            ) : (
              <View style={{ gap: spacing.sm }}>
                <Button label="Scatta foto" icon="camera" onPress={takePhoto} testID="scan-camera-button" />
                <View style={{ flexDirection: "row", gap: spacing.sm }}>
                  <Button label="Galleria" icon="image-multiple" variant="secondary" size="sm" onPress={fromLibrary} testID="scan-library-button" style={{ flex: 1 }} />
                  <Button label="PDF" icon="file-pdf-box" variant="secondary" size="sm" onPress={fromPdf} testID="scan-pdf-button" style={{ flex: 1 }} />
                </View>
              </View>
            )}
            {error ? (
              <Text style={styles.error} testID="scan-error">
                {error}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <Card style={{ gap: spacing.sm }} testID="scan-header">
              <Input label="Fornitore" testID="scan-supplier-input" value={supplier} onChangeText={setSupplier} />
              <Text style={styles.sub}>
                {[scan.doc_number ? `Documento n. ${scan.doc_number}` : "", scan.doc_date ? fmtDate(scan.doc_date) : ""].filter(Boolean).join(" · ") || "Numero e data non trovati"}
              </Text>
              {scan.duplicate ? (
                <Text style={[styles.sub, { color: colors.warning }]} testID="scan-duplicate">
                  Attenzione: questo documento risulta già caricato{scan.duplicate_date ? ` il ${fmtDate(scan.duplicate_date)}` : ""}. Salvando, le quantità verranno aggiunte di nuovo.
                </Text>
              ) : null}
              <Input label="Ricarico nuovi articoli (%)" testID="scan-markup-review" value={markup} onChangeText={applyMarkup} keyboardType="decimal-pad" />
            </Card>

            {scan.rows.map((r) => {
              const s = rows[r.key];
              if (!s) return null;
              const qty = parseImporto(s.qty) || 0;
              return (
                <Card key={r.key} style={{ gap: spacing.sm, opacity: s.on ? 1 : 0.5 }} testID={`scan-row-${r.key}`}>
                  <View style={styles.rowHead}>
                    <Pressable onPress={() => setRow(r.key, { on: !s.on })} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: s.on }} testID={`scan-row-toggle-${r.key}`} style={styles.check}>
                      <MaterialCommunityIcons name={s.on ? "checkbox-marked" : "checkbox-blank-outline"} size={26} color={s.on ? colors.brandPrimary : colors.muted} />
                    </Pressable>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.code}>{r.code || "Senza codice"}</Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {r.description}
                      </Text>
                    </View>
                    {r.match ? <Badge label="Aggiorna" tone="info" /> : <Badge label="Nuovo" tone="brand" />}
                  </View>
                  {s.on ? (
                    <>
                      {r.match ? (
                        <Text style={styles.sub} testID={`scan-row-match-${r.key}`}>
                          {r.match.name} · {dec(r.match.quantity)} → {dec(Math.round((r.match.quantity + qty) * 100) / 100)} pz · costo {eur(r.match.purchase_price)} → {eur(parseImporto(s.net) || 0)}
                        </Text>
                      ) : (
                        <>
                          <Input label="Nome articolo" testID={`scan-row-name-${r.key}`} value={s.name} onChangeText={(v) => setRow(r.key, { name: v })} />
                          <View style={styles.chips}>
                            {CATEGORIES.map(([v, l]) => (
                              <Chip key={v} label={l} selected={s.category === v} onPress={() => setRow(r.key, { category: v })} testID={`scan-row-cat-${r.key}-${v}`} />
                            ))}
                          </View>
                        </>
                      )}
                      <Text style={styles.sub}>
                        Listino {eur(r.list_price)}
                        {r.discount_pct ? ` · sconto ${dec(r.discount_pct)}%` : ""} · IVA {dec(r.vat_pct)}%
                      </Text>
                      <View style={styles.fields}>
                        <View style={styles.field}>
                          <Input label="Pezzi" testID={`scan-row-qty-${r.key}`} value={s.qty} onChangeText={(v) => setRow(r.key, { qty: v })} keyboardType="decimal-pad" />
                        </View>
                        <View style={styles.field}>
                          <Input
                            label="Netto €"
                            testID={`scan-row-net-${r.key}`}
                            value={s.net}
                            onChangeText={(v) => {
                              const n = parseImporto(v);
                              setRow(r.key, { net: v, ...(isNaN(n) ? {} : { vat: dec(Math.round(n * (1 + r.vat_pct / 100) * 100) / 100), ...(r.match ? {} : { sale: withMarkup(n, pct()) }) }) });
                            }}
                            keyboardType="decimal-pad"
                          />
                        </View>
                        <View style={styles.field}>
                          <Input label="Con IVA €" testID={`scan-row-vat-${r.key}`} value={s.vat} onChangeText={(v) => setRow(r.key, { vat: v })} keyboardType="decimal-pad" />
                        </View>
                        {!r.match ? (
                          <View style={styles.field}>
                            <Input label="Vendita €" testID={`scan-row-sale-${r.key}`} value={s.sale} onChangeText={(v) => setRow(r.key, { sale: v })} keyboardType="decimal-pad" />
                          </View>
                        ) : null}
                      </View>
                    </>
                  ) : null}
                </Card>
              );
            })}
          </>
        )}
      </KeyboardAwareScrollView>

      {scan ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md, backgroundColor: colors.surfaceSecondary, borderTopColor: colors.border }]}>
          {error ? (
            <Text style={styles.error} testID="scan-error">
              {error}
            </Text>
          ) : null}
          <Text style={styles.sub}>Totale righe selezionate (IVA incl.): {eur(total)}</Text>
          <Button label={`Carica ${selected.length} articoli in ${destName}`} icon="check" onPress={submit} loading={apply.isPending} testID="scan-apply-button" />
        </View>
      ) : null}

      <PriceSuggestionDialog
        items={suggestions}
        onClose={() => {
          setSuggestions([]);
          safeBack(router);
        }}
      />

      <Modal visible={!!gate} transparent animationType="fade" onRequestClose={() => setGate(null)}>
        <View style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="scan-permission">
            <MaterialCommunityIcons name="camera-outline" size={36} color={colors.brandPrimary} />
            <Text style={styles.name}>Fotocamera</Text>
            <Text style={styles.sub}>
              {gate === "blocked"
                ? "L'accesso alla fotocamera è disattivato. Attivalo nelle impostazioni per fotografare i documenti, oppure scegli una foto dalla galleria."
                : "Serve la fotocamera per fotografare bolle e fatture e caricare i ricambi in magazzino."}
            </Text>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setGate(null)} testID="scan-permission-cancel" style={{ flex: 1 }} />
              {gate === "blocked" ? (
                <Button
                  label="Apri impostazioni"
                  size="sm"
                  onPress={() => {
                    setGate(null);
                    Linking.openSettings();
                  }}
                  testID="scan-open-settings"
                  style={{ flex: 1 }}
                />
              ) : (
                <Button label="Consenti" size="sm" onPress={askCamera} testID="scan-permission-allow" style={{ flex: 1 }} />
              )}
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  code: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  busy: { alignItems: "center", gap: spacing.sm, padding: spacing.xl },
  error: { color: colors.error, fontSize: fontSizes.sm },
  rowHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  check: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  field: { flexBasis: "47%", flexGrow: 1 },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, padding: spacing.lg, gap: spacing.sm, borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md, alignItems: "center" },
}));
