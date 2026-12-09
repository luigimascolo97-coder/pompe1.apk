// Storico prezzi di acquisto di un ricambio, anno per anno, e registrazione di un nuovo acquisto.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { useState } from "react";
import { Modal, Platform, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { api } from "@/src/lib/api";
import { authHeaders, openAuthedFile, readError } from "@/src/lib/files";
import { uploadForm } from "@/src/utils/upload";
import { PriceSuggestionDialog, type PriceSuggestion } from "@/src/components/price-suggestion";
import { eur, parseImporto } from "@/src/lib/format";
import type { Part } from "@/src/lib/types";
import { Badge, Button, Card, IconButton, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface PriceData {
  current: number;
  entries: { id: string; price: number; quantity: number | null; supplier: string; kind: string; user_name: string; date: string; invoice_name?: string | null }[];
  suppliers: { supplier: string; last_price: number; last_date: string; min_price: number; count: number; best: boolean }[];
  years: { year: number; avg: number; min: number; max: number; count: number; quantity: number; suppliers: string[]; change_pct: number | null }[];
}

const KIND_LABEL: Record<string, string> = { acquisto: "Acquisto", modifica: "Prezzo modificato", iniziale: "Prezzo iniziale", listino: "Listino fornitore" };
const asDate = (s: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function PriceHistorySection({ part }: { part: Part }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState("");
  const [supplier, setSupplier] = useState("");
  const [day, setDay] = useState(today());
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [suggestions, setSuggestions] = useState<PriceSuggestion[]>([]);
  const [attaching, setAttaching] = useState<string | null>(null);

  const pickPdf = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: false });
    return r.canceled ? null : r.assets[0];
  };
  const uploadInvoice = async (entryId: string, a: DocumentPicker.DocumentPickerAsset) => {
    const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/prices/${entryId}/invoice`, {
      headers: await authHeaders(),
      files: { file: { uri: a.uri, name: a.name || "fattura.pdf", mimeType: "application/pdf" } },
    });
    if (!res.ok) throw new Error(await readError(res, "Fattura non caricata"));
  };
  // allega la fattura del fornitore a un acquisto già registrato
  const attachTo = async (entryId: string) => {
    const a = await pickPdf();
    if (!a) return;
    setAttaching(entryId);
    try {
      await uploadInvoice(entryId, a);
      queryClient.invalidateQueries({ queryKey: ["prices", part.id] });
      toast.show("Fattura fornitore allegata");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Errore", "error");
    } finally {
      setAttaching(null);
    }
  };

  const q = useQuery({ queryKey: ["prices", part.id], queryFn: () => api.get<PriceData>(`/api/parts/${part.id}/prices`) });
  const d = q.data;

  const buy = useMutation({
    mutationFn: () =>
      api.post<Part & { price_entry_id: string | null; price_suggestion: Omit<PriceSuggestion, "part_id" | "name"> | null }>(`/api/parts/${part.id}/purchases`, {
        quantity: parseImporto(qty),
        unit_price: parseImporto(price),
        supplier: supplier.trim(),
        date: day || null,
      }),
    onSuccess: async (r) => {
      if (pdf && r.price_entry_id) {
        try {
          await uploadInvoice(r.price_entry_id, pdf);
        } catch (e) {
          toast.show(e instanceof Error ? `Acquisto salvato, ma ${e.message.toLowerCase()}` : "Fattura non caricata", "error");
        }
      }
      if (r.price_suggestion) setSuggestions([{ part_id: part.id, name: part.name, ...r.price_suggestion }]);
      queryClient.invalidateQueries({ queryKey: ["prices", part.id] });
      queryClient.invalidateQueries({ queryKey: ["part", part.id] });
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      queryClient.invalidateQueries({ queryKey: ["moves"] });
      toast.show(`Acquisto registrato: +${parseImporto(qty)} pz`);
      setOpen(false);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });

  const openSheet = () => {
    setQty("1");
    setPrice(part.purchase_price ? String(part.purchase_price).replace(".", ",") : "");
    setSupplier(part.supplier ?? "");
    setDay(today());
    setPdf(null);
    setError(null);
    setOpen(true);
  };
  const submit = () => {
    const n = parseImporto(qty);
    const p = parseImporto(price);
    if (isNaN(n) || n <= 0) return setError("Quantità non valida");
    if (isNaN(p) || p < 0) return setError("Prezzo non valido");
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return setError("Data nel formato AAAA-MM-GG");
    setError(null);
    buy.mutate();
  };

  const entries = d?.entries ?? [];
  const shown = showAll ? entries : entries.slice(0, 5);

  return (
    <View style={styles.section} testID="price-history-section">
      <View style={styles.titleRow}>
        <Text style={styles.label}>Storico prezzi di acquisto</Text>
        <Button label="Registra acquisto" icon="cart-plus" size="sm" variant="secondary" onPress={openSheet} testID="price-buy-button" />
      </View>
      {!d || (d.years.length === 0 && entries.length === 0) ? (
        <Text style={styles.sub}>Registra gli acquisti per vedere come cambia il prezzo negli anni.</Text>
      ) : (
        <>
          {d.suppliers.length > 1 ? (
            <Card style={{ gap: spacing.xs }} testID="price-suppliers-compare">
              <Text style={styles.label}>Confronto fornitori · ultimo prezzo pagato</Text>
              {d.suppliers.map((c) => (
                <View key={c.supplier} style={styles.compRow} testID={`price-supplier-${c.supplier.replace(/[^a-z0-9]+/gi, "-")}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.entryTitle}>{c.supplier}</Text>
                    <Text style={styles.sub}>
                      {asDate(c.last_date).toLocaleDateString("it-IT")} · min {eur(c.min_price)} · {c.count} {c.count === 1 ? "acquisto" : "acquisti"}
                    </Text>
                  </View>
                  {c.best ? <Badge label="Più conveniente" tone="success" /> : null}
                  <Text style={[styles.price, c.best && { color: colors.success }]}>{eur(c.last_price)}</Text>
                </View>
              ))}
            </Card>
          ) : null}
          <View style={styles.years}>
            {d.years.map((y) => (
              <Card key={y.year} style={styles.yearCard} testID={`price-year-${y.year}`}>
                <View style={styles.yearHead}>
                  <Text style={styles.year}>{y.year}</Text>
                  {y.change_pct !== null ? (
                    <View style={styles.change}>
                      <MaterialCommunityIcons name={y.change_pct > 0 ? "arrow-up" : y.change_pct < 0 ? "arrow-down" : "minus"} size={16} color={y.change_pct > 0 ? colors.error : y.change_pct < 0 ? colors.success : colors.muted} />
                      <Text style={[styles.changeText, { color: y.change_pct > 0 ? colors.error : y.change_pct < 0 ? colors.success : colors.muted }]}>
                        {y.change_pct > 0 ? "+" : ""}
                        {y.change_pct}%
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.avg}>{eur(y.avg)}</Text>
                <Text style={styles.sub}>
                  media · min {eur(y.min)} · max {eur(y.max)}
                </Text>
                <Text style={styles.sub} numberOfLines={4}>
                  {y.count} {y.count === 1 ? "registrazione" : "registrazioni"}
                  {y.quantity ? ` · ${y.quantity} pz acquistati` : ""}
                  {y.suppliers.length ? ` · ${y.suppliers.join(", ")}` : ""}
                </Text>
              </Card>
            ))}
          </View>
          <Card style={{ gap: 0 }}>
            {shown.map((e) => (
              <View key={e.id} style={styles.entry} testID={`price-entry-${e.id}`}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.entryTitle}>
                    {asDate(e.date).toLocaleDateString("it-IT")} · {KIND_LABEL[e.kind] ?? e.kind}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {[e.quantity ? `${e.quantity} pz` : "", e.supplier, e.user_name].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <Text style={styles.price}>{eur(e.price)}</Text>
                {e.kind === "acquisto" ? (
                  e.invoice_name ? (
                    <IconButton icon="file-pdf-box" tone="brand" onPress={() => openAuthedFile(`/api/prices/${e.id}/invoice`)} testID={`price-invoice-open-${e.id}`} />
                  ) : (
                    <IconButton icon="paperclip" onPress={() => attaching !== e.id && attachTo(e.id)} testID={`price-invoice-attach-${e.id}`} />
                  )
                ) : null}
              </View>
            ))}
            {entries.length > 5 ? (
              <Button label={showAll ? "Mostra meno" : `Mostra tutti (${entries.length})`} variant="ghost" size="sm" onPress={() => setShowAll((v) => !v)} testID="price-show-all-button" />
            ) : null}
          </Card>
        </>
      )}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="price-buy-sheet">
            <Text style={styles.panelTitle}>Registra acquisto</Text>
            <Text style={styles.sub}>{part.name} · aggiunge i pezzi al magazzino e aggiorna il prezzo di acquisto</Text>
            <View style={styles.rowInputs}>
              <View style={{ flex: 1 }}>
                <Input label="Quantità" testID="price-buy-qty" value={qty} onChangeText={(v) => { setQty(v); setError(null); }} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Prezzo unitario €" testID="price-buy-price" value={price} onChangeText={(v) => { setPrice(v); setError(null); }} keyboardType="decimal-pad" />
              </View>
            </View>
            <Input label="Fornitore" testID="price-buy-supplier" value={supplier} onChangeText={setSupplier} />
            <Button
              label={pdf ? pdf.name : "Allega fattura fornitore (PDF)"}
              icon={pdf ? "file-pdf-box" : "paperclip"}
              variant="secondary"
              size="sm"
              onPress={async () => {
                const a = await pickPdf();
                if (a) setPdf(a);
              }}
              testID="price-buy-pdf-button"
            />
            <Input label="Data acquisto (AAAA-MM-GG)" testID="price-buy-date" value={day} onChangeText={(v) => { setDay(v); setError(null); }} placeholder={today()} />
            {error ? (
              <Text style={styles.error} testID="price-buy-error">
                {error}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setOpen(false)} testID="price-buy-cancel" style={{ flex: 1 }} />
              <Button label="Registra" icon="check" size="sm" onPress={submit} loading={buy.isPending} testID="price-buy-save" style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <PriceSuggestionDialog items={suggestions} onClose={() => setSuggestions([])} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  section: { gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  label: { flex: 1, color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  years: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  yearCard: { flexGrow: 1, flexBasis: "45%", gap: 2 },
  yearHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  year: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  change: { flexDirection: "row", alignItems: "center", gap: 2 },
  changeText: { fontSize: fontSizes.sm, fontWeight: "700" },
  avg: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 24 },
  entry: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  entryTitle: { color: colors.onSurface, fontSize: fontSizes.sm, fontWeight: "600" },
  price: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 440, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  panelTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  compRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs },
  rowInputs: { flexDirection: "row", gap: spacing.md },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
}));
