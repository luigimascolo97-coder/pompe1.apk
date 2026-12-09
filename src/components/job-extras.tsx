// Sezioni del dettaglio lavoro: ricambi usati (scarico magazzino) e fatturazione.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Modal, Platform, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { api } from "@/src/lib/api";
import { openAuthedFile } from "@/src/lib/files";
import { eur, parseImporto } from "@/src/lib/format";
import type { Invoice, Job, Part, Vehicle } from "@/src/lib/types";
import { Button, Card, IconButton, Input, MaterialCommunityIcons, SelectSheet } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export function jobTotal(job: Job): number {
  // il prezzo stimato è già tutto (manodopera + ricambi, IVA esclusa)
  return Math.round((job.price ?? 0) * 100) / 100;
}

export const VAT_PCT = 22;

export function VatBreakdown({ net, testID }: { net: number; testID?: string }) {
  const styles = useStyles();
  const vat = Math.round(net * VAT_PCT) / 100;
  return (
    <View style={styles.vatBox} testID={testID}>
      <View style={styles.vatRow}>
        <Text style={styles.sub}>Imponibile</Text>
        <Text style={styles.vatVal}>{eur(net)}</Text>
      </View>
      <View style={styles.vatRow}>
        <Text style={styles.sub}>IVA {VAT_PCT}%</Text>
        <Text style={styles.vatVal} testID={testID ? `${testID}-iva` : undefined}>
          {eur(vat)}
        </Text>
      </View>
      <View style={styles.vatRow}>
        <Text style={styles.vatStrong}>Totale IVA inclusa</Text>
        <Text style={styles.vatStrong} testID={testID ? `${testID}-totale` : undefined}>
          {eur(Math.round((net + vat) * 100) / 100)}
        </Text>
      </View>
    </View>
  );
}

export function JobPartsSection({ job }: { job: Job }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [picker, setPicker] = useState(false);
  const [selected, setSelected] = useState<Part | null>(null);
  const [qty, setQty] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const locked = !!job.invoice_id;

  // officina + magazzini dei mezzi: per i lavori fuori sede si scarica dal furgone
  const partsQ = useQuery({ queryKey: ["parts", "tutti"], queryFn: () => api.get<Part[]>("/api/parts?warehouse=tutti") });
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const whereOf = (p: Part) => (p.vehicle_id ? (vehiclesQ.data ?? []).find((v) => v.id === p.vehicle_id)?.name ?? "Furgone" : "Officina");

  const wanted = parseImporto(qty) || 0;
  const short = !!selected && (selected.quantity <= 0 || wanted > selected.quantity);
  const eqQ = useQuery({
    queryKey: ["equivalents", selected?.id],
    queryFn: () => api.get<{ id: string; name: string; quantity: number; warehouse: string; location: string; sale_price: number; matched: { code: string }[] }[]>(`/api/parts/${selected!.id}/equivalents`),
    enabled: short,
  });
  const swaps = (eqQ.data ?? []).filter((e) => e.quantity > 0);
  const swapTo = (id: string) => {
    const p = (partsQ.data ?? []).find((x) => x.id === id);
    if (!p) return;
    setSelected(p);
    setError(null);
    toast.show(`Sostituito con ${p.name}`);
  };

  const add = useMutation({
    mutationFn: () => api.post<Job>(`/api/jobs/${job.id}/parts`, { part_id: selected!.id, quantity: parseImporto(qty) }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Ricambio scaricato dal magazzino");
      setSelected(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });

  const remove = useMutation({
    mutationFn: (lineId: string) => api.delete<Job>(`/api/jobs/${job.id}/parts/${lineId}`),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Ricambio restituito al magazzino");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const submit = () => {
    const n = parseImporto(qty);
    if (isNaN(n) || n <= 0) {
      setError("Quantità non valida");
      return;
    }
    if (selected && n > selected.quantity) {
      setError(`Giacenza insufficiente: disponibili ${selected.quantity} pz`);
      return;
    }
    setError(null);
    add.mutate();
  };

  const lines = job.parts ?? [];
  const options = [...(partsQ.data ?? [])]
    .sort((a, b) => Number(!!a.vehicle_id) - Number(!!b.vehicle_id) || a.name.localeCompare(b.name))
    .map((p) => ({
      value: p.id,
      label: p.vehicle_id ? `🚐 ${p.name}` : p.name,
      sub: `${whereOf(p)} · ${p.code ? `Cod. ${p.code} · ` : ""}Giacenza ${p.quantity} · ${eur(p.sale_price)}`,
      search: [p.code, ...(p.alt_codes ?? []).map((c) => c.code)].map((c) => `${c} ${c.replace(/[\s.\-/]/g, "")}`).join(" "),
    }));

  return (
    <View style={styles.section} testID="job-parts-section">
      <View style={styles.titleRow}>
        <Text style={styles.sectionLabel}>Ricambi utilizzati</Text>
        {!locked ? <Button label="Aggiungi" icon="plus" size="sm" variant="secondary" onPress={() => setPicker(true)} testID="job-add-part-button" /> : null}
      </View>
      {lines.length === 0 ? (
        <Text style={styles.sub}>Nessun ricambio: aggiungili per scaricarli dal magazzino.</Text>
      ) : (
        <Card style={styles.linesCard}>
          {lines.map((l) => (
            <View key={l.id} style={styles.line} testID={`job-part-line-${l.id}`}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lineName}>{l.name}</Text>
                <Text style={styles.sub}>
                  {l.quantity} × {eur(l.unit_price)}
                  {l.warehouse && l.warehouse !== "Officina" ? ` · da ${l.warehouse}` : ""}
                </Text>
              </View>
              <Text style={[styles.sub, { fontWeight: "600" }]}>Incluso</Text>
              {!locked ? <IconButton icon="close" onPress={() => remove.mutate(l.id)} tone="danger" testID={`job-part-remove-${l.id}`} /> : null}
            </View>
          ))}
        </Card>
      )}

      <SelectSheet
        visible={picker}
        title="Scegli ricambio"
        options={options}
        value={null}
        onSelect={(v) => {
          setSelected((partsQ.data ?? []).find((p) => p.id === v) ?? null);
          setQty("1");
          setError(null);
        }}
        onClose={() => setPicker(false)}
        searchable
        searchPlaceholder="Cerca nome o codice…"
        testID="job-part-picker"
      />

      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
            <Text style={styles.panelTitle}>{selected?.name}</Text>
            <Text style={styles.sub}>
              Disponibili in {selected ? whereOf(selected) : "magazzino"}: {selected?.quantity ?? 0} pz
            </Text>
            <Input label="Quantità da usare" testID="job-part-qty-input" value={qty} onChangeText={(v) => {
              setQty(v);
              setError(null);
            }} keyboardType="decimal-pad" />
            {error ? (
              <Text style={styles.error} testID="job-part-error">
                {error}
              </Text>
            ) : null}
            {short && swaps.length ? (
              <View style={{ gap: spacing.xs }} testID="job-part-swaps">
                <Text style={styles.sectionLabel}>{selected!.quantity <= 0 ? "Esaurito · usa un equivalente" : "Pezzi insufficienti · usa un equivalente"}</Text>
                {swaps.slice(0, 4).map((e) => (
                  <View key={e.id} style={styles.line}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lineName} numberOfLines={1}>
                        {e.name}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {e.quantity} pz · {e.warehouse}
                        {e.location ? ` · ${e.location}` : ""} · {eur(e.sale_price)}
                      </Text>
                    </View>
                    <Button label="Usa" icon="swap-horizontal" size="sm" variant="secondary" onPress={() => swapTo(e.id)} testID={`job-part-swap-${e.id}`} />
                  </View>
                ))}
              </View>
            ) : short && eqQ.isSuccess ? (
              <Text style={styles.sub} testID="job-part-no-swaps">
                Nessun equivalente disponibile in magazzino.
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setSelected(null)} testID="job-part-cancel-button" style={{ flex: 1 }} />
              <Button label="Scarica" size="sm" onPress={submit} loading={add.isPending} testID="job-part-save-button" style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

interface CalibrationLite {
  id: string;
  pump_code: string;
  title: string;
  brand: string;
  file_name: string;
  mime: string;
}

export function JobCalibrationSection({ code }: { code: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const q = useQuery({
    queryKey: ["calibrations", "code", code],
    queryFn: () => api.get<CalibrationLite[]>(`/api/calibrations?pump_code=${encodeURIComponent(code)}`),
    enabled: !!code,
  });
  if (!code) return null;
  const items = q.data ?? [];
  return (
    <View style={styles.section} testID="job-calibration-section">
      <Text style={styles.sectionLabel}>Taratura pompa {code}</Text>
      {q.isLoading ? null : items.length === 0 ? (
        <Card style={styles.calibCard}>
          <Text style={styles.sub} testID="job-calibration-none">
            Nessuna tabella per questo codice.
          </Text>
          <Button label="Carica tabella" icon="upload" size="sm" variant="secondary" onPress={() => router.push(`/tarature?code=${encodeURIComponent(code)}`)} testID="job-calibration-upload-button" />
        </Card>
      ) : (
        items.map((c) => (
          <Card key={c.id} style={styles.calibCard}>
            <MaterialCommunityIcons name={c.mime === "application/pdf" ? "file-pdf-box" : "file-word-box"} size={30} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.lineName} numberOfLines={1}>
                {c.title || c.file_name}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {[c.brand, c.file_name].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Button label="Apri" icon="open-in-new" size="sm" onPress={() => openAuthedFile(`/api/calibrations/${c.id}/file`)} testID={`job-calibration-open-${c.id}`} />
          </Card>
        ))
      )}
    </View>
  );
}

export function JobInvoiceSection({ job, beforeCreate }: { job: Job; beforeCreate?: () => Promise<void> }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const total = jobTotal(job);
  const finished = job.status === "completato" || job.status === "consegnato";

  const create = useMutation({
    mutationFn: async () => {
      if (beforeCreate) await beforeCreate();
      return api.post<Invoice>(`/api/jobs/${job.id}/invoice`, {});
    },
    onSuccess: (inv) => {
      queryClient.invalidateQueries();
      toast.show(`Fattura ${inv.number} creata`);
      router.push(`/fattura/${inv.id}`);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  return (
    <Card testID="job-invoice-section" style={styles.invoiceCard}>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionLabel}>Totale lavoro</Text>
          <Text style={styles.total} testID="job-total">
            {eur(total)}
          </Text>
          <Text style={styles.sub}>
            Prezzo stimato · ricambi e manodopera inclusi · IVA esclusa
          </Text>
        </View>
        <MaterialCommunityIcons name="receipt" size={28} color={colors.brandPrimary} />
      </View>
      {total > 0 ? <VatBreakdown net={total} testID="job-total-iva" /> : null}
      {job.invoice_id ? (
        <Button label="Apri fattura" icon="file-document-outline" variant="secondary" onPress={() => router.push(`/fattura/${job.invoice_id}`)} testID="job-open-invoice-button" />
      ) : finished ? (
        <Button label="Crea fattura" icon="file-document-outline" onPress={() => create.mutate()} loading={create.isPending} testID="job-create-invoice-button" />
      ) : (
        <Text style={styles.sub}>Segna il lavoro come completato per creare la fattura.</Text>
      )}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  section: { gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  sectionLabel: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  linesCard: { paddingVertical: spacing.xs, gap: 0 },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  lineName: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  lineTotal: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  invoiceCard: { gap: spacing.md },
  vatBox: { gap: 4, paddingTop: spacing.xs },
  vatRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  vatVal: { color: colors.onSurface, fontSize: fontSizes.base },
  vatStrong: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  calibCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, flexWrap: "wrap" },
  total: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 30, lineHeight: 34 },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  panelTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
}));
