import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { Modal, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { daysUntil, eur, fmtDate, giorniTone, giorniLabel, isValidDateStr, parseImporto, RENEWAL_LABELS, todayStr } from "@/src/lib/format";
import type { Vehicle } from "@/src/lib/types";
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  DateField,
  Header,
  IconButton,
  Input,
  LoadingView,
  MaterialCommunityIcons,
  Screen,
  SectionTitle,
  SwitchRow,
} from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { VehicleService } from "@/src/components/vehicle-service";
import { VehicleCosts } from "@/src/components/vehicle-costs";
import { CopyInventory } from "@/src/components/copy-inventory";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

const RENEWAL_TYPES = ["assicurazione", "bollo", "revisione", "manutenzione"];
const DEADLINE_ICON: Record<string, string> = { assicurazione: "shield-car", bollo: "receipt", revisione: "car-wrench", manutenzione: "wrench-outline" };

interface VehicleFormState {
  name: string;
  plate: string;
  brand: string;
  model: string;
  insurance_expiry: string | null;
  bollo_expiry: string | null;
  revisione_expiry: string | null;
  notes: string;
  vehicle_type: "furgone" | "personale";
}

const emptyForm = (): VehicleFormState => ({ name: "", plate: "", brand: "", model: "", insurance_expiry: null, bollo_expiry: null, revisione_expiry: null, notes: "", vehicle_type: "furgone" });

export default function VeicoloRoute() {
  return (
    <Protected>
      <VeicoloScreen />
    </Protected>
  );
}

function VeicoloScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = !id || id === "nuova";
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useStyles();

  const [form, setForm] = useState<VehicleFormState>(emptyForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editMode, setEditMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renewalSheet, setRenewalSheet] = useState(false);
  const [deadlineSheet, setDeadlineSheet] = useState(false);

  const vehicleQ = useQuery({ queryKey: ["vehicle", id], queryFn: () => api.get<Vehicle>(`/api/vehicles/${id}`), enabled: !isNew });

  useEffect(() => {
    if (vehicleQ.data) {
      const v = vehicleQ.data;
      setForm({ name: v.name ?? "", plate: v.plate ?? "", brand: v.brand ?? "", model: v.model ?? "", insurance_expiry: v.insurance_expiry ?? null, bollo_expiry: v.bollo_expiry ?? null, revisione_expiry: v.revisione_expiry ?? null, notes: v.notes ?? "", vehicle_type: v.vehicle_type === "personale" ? "personale" : "furgone" });
    }
  }, [vehicleQ.data]);

  const set = <K extends keyof VehicleFormState>(key: K, value: VehicleFormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = useMutation({
    mutationFn: () => (isNew ? api.post<Vehicle>("/api/vehicles", form) : api.patch<Vehicle>(`/api/vehicles/${id}`, form)),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show(isNew ? "Veicolo aggiunto alla flotta" : "Veicolo aggiornato");
      if (isNew) safeBack(router);
      else setEditMode(false);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore di salvataggio", "error"),
  });

  const del = useMutation({
    mutationFn: () => api.delete(`/api/vehicles/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Veicolo eliminato");
      safeBack(router);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "Il nome è obbligatorio";
    for (const [key, label] of [["insurance_expiry", "Assicurazione"], ["bollo_expiry", "Bollo"], ["revisione_expiry", "Revisione"]] as const) {
      const v = form[key];
      if (v && !isValidDateStr(v)) errs[key] = `${label}: data non valida`;
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const formView = (
    <>
      <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={90} keyboardShouldPersistTaps="handled">
        <View style={{ gap: spacing.xs }}>
          <Text style={styles.sub}>Tipo veicolo</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            <Chip label="Furgone aziendale" selected={form.vehicle_type === "furgone"} onPress={() => set("vehicle_type", "furgone")} testID="veicolo-tipo-furgone" />
            <Chip label="Auto personale / Altro mezzo" selected={form.vehicle_type === "personale"} onPress={() => set("vehicle_type", "personale")} testID="veicolo-tipo-personale" />
          </View>
          <Text style={styles.sub}>{form.vehicle_type === "furgone" ? "Ha un proprio inventario ricambi a bordo." : "Solo scadenze, costi e interventi: nessun inventario ricambi."}</Text>
        </View>
        <Input label="Nome veicolo *" testID="veicolo-input-nome" value={form.name} onChangeText={(v) => set("name", v)} placeholder="Es. Furgone officina" error={errors.name} />
        <Input label="Targa" testID="veicolo-input-targa" value={form.plate} onChangeText={(v) => set("plate", v.toUpperCase())} autoCapitalize="characters" placeholder="AB123CD" />
        <Input label="Marca" testID="veicolo-input-marca" value={form.brand} onChangeText={(v) => set("brand", v)} placeholder="Es. Fiat" />
        <Input label="Modello" testID="veicolo-input-modello" value={form.model} onChangeText={(v) => set("model", v)} placeholder="Es. Ducato 2.3" />
        <DateField label="Scadenza assicurazione" testID="veicolo-input-assicurazione" value={form.insurance_expiry} onChange={(v) => set("insurance_expiry", v)} />
        {errors.insurance_expiry ? <Text style={styles.errorText}>{errors.insurance_expiry}</Text> : null}
        <DateField label="Scadenza bollo" testID="veicolo-input-bollo" value={form.bollo_expiry} onChange={(v) => set("bollo_expiry", v)} />
        {errors.bollo_expiry ? <Text style={styles.errorText}>{errors.bollo_expiry}</Text> : null}
        <DateField label="Scadenza revisione" testID="veicolo-input-revisione" value={form.revisione_expiry} onChange={(v) => set("revisione_expiry", v)} />
        {errors.revisione_expiry ? <Text style={styles.errorText}>{errors.revisione_expiry}</Text> : null}
        <Input label="Note" testID="veicolo-input-note" value={form.notes} onChangeText={(v) => set("notes", v)} multiline placeholder="Note sul veicolo…" />
        <View style={{ height: 120 + insets.bottom }} />
      </KeyboardAwareScrollView>
      <KeyboardStickyView style={styles.sticky} offset={{ closed: 0, opened: -12 }}>
        <Button label={isNew ? "Aggiungi veicolo" : "Salva modifiche"} onPress={() => validate() && save.mutate()} loading={save.isPending} full testID="veicolo-save-button" />
      </KeyboardStickyView>
    </>
  );

  if (isNew || editMode) {
    return (
      <Screen testID="veicolo-form-screen">
        <Header title={isNew ? "Nuovo veicolo" : "Modifica veicolo"} onBack={() => (isNew ? safeBack(router) : setEditMode(false))} />
        {formView}
      </Screen>
    );
  }

  if (vehicleQ.isLoading) {
    return (
      <Screen testID="veicolo-detail-screen">
        <LoadingView />
      </Screen>
    );
  }
  if (vehicleQ.isError || !vehicleQ.data) {
    return (
      <Screen testID="veicolo-detail-screen">
        <Header title="Veicolo" onBack={() => safeBack(router)} />
        <Card style={styles.hintCard}>
          <Text style={styles.hintText}>Impossibile caricare il veicolo.</Text>
          <Button label="Riprova" variant="secondary" onPress={() => vehicleQ.refetch()} testID="veicolo-retry-button" />
        </Card>
      </Screen>
    );
  }

  const v = vehicleQ.data;
  const deadlines = v.deadlines ?? [];
  const renewals = [...(v.renewals ?? [])].sort((a, b) => (a.data < b.data ? 1 : -1));
  const totaleRinnovi = renewals.reduce((acc, r) => acc + (r.costo ?? 0), 0);

  return (
    <Screen testID="veicolo-detail-screen">
      <Header
        title={v.name}
        subtitle={[v.brand, v.model].filter(Boolean).join(" ") || v.plate || undefined}
        onBack={() => safeBack(router)}
        right={
          <View style={{ flexDirection: "row" }}>
            <IconButton icon="pencil" onPress={() => setEditMode(true)} testID="veicolo-edit-header-button" />
            <IconButton icon="trash-can-outline" onPress={() => setConfirmDelete(true)} tone="danger" testID="veicolo-delete-button" />
          </View>
        }
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + 32, gap: spacing.md }}>
      <Badge label={v.vehicle_type === "personale" ? "Auto personale / Altro mezzo" : "Furgone aziendale"} tone="neutral" testID="veicolo-tipo-badge" />
      {v.vehicle_type === "personale" ? null : <CopyInventory vehicleId={v.id} />}
      <SectionTitle action={<Text style={styles.link} onPress={() => setDeadlineSheet(true)} testID="veicolo-edit-deadlines-link">{deadlines.length ? "Modifica date" : "Imposta date"}</Text>}>Scadenze</SectionTitle>
      <Card testID="veicolo-deadline-card">
        {deadlines.length === 0 ? (
          <Text style={styles.sub}>Nessuna scadenza impostata: tocca &quot;Imposta date&quot; per salvare revisione, bollo e assicurazione</Text>
        ) : (
          deadlines.map((d) => {
            const giorni = daysUntil(d.data);
            const tone = giorniTone(giorni);
            return (
              <View key={d.tipo} style={styles.deadlineRow}>
                <MaterialCommunityIcons name={(DEADLINE_ICON[d.tipo] ?? "car") as any} size={20} color={colors.brandPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.deadlineLabel}>{RENEWAL_LABELS[d.tipo] ?? d.tipo}</Text>
                  <Text style={styles.sub}>{fmtDate(d.data)}</Text>
                </View>
                {giorni !== null && tone ? <Badge label={giorniLabel(giorni)} tone={tone} testID={`veicolo-deadline-badge-${d.tipo}`} /> : null}
              </View>
            );
          })
        )}
      </Card>

      <SectionTitle action={<Text style={styles.link} onPress={() => setRenewalSheet(true)} testID="veicolo-add-renewal-link">Registra rinnovo</Text>}>
        Rinnovi e spese
      </SectionTitle>
      {renewals.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Text style={styles.sub}>Nessun rinnovo registrato</Text>
        </Card>
      ) : (
        <View style={{ gap: spacing.sm }}>
          {renewals.map((r) => (
            <Card key={r.id} testID={`renewal-row-${r.id}`}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.titleRow}>
                    <MaterialCommunityIcons name={(DEADLINE_ICON[r.tipo] ?? "car") as any} size={16} color={colors.muted} />
                    <Text style={styles.deadlineLabel}>{RENEWAL_LABELS[r.tipo] ?? r.tipo}</Text>
                    {r.pagato ? <Badge label="Pagato" tone="success" testID={`renewal-paid-${r.id}`} /> : <Badge label="Da pagare" tone="warning" testID={`renewal-unpaid-${r.id}`} />}
                  </View>
                  <Text style={styles.sub}>
                    {fmtDate(r.data)}
                    {r.costo ? ` · ${eur(r.costo)}` : ""}
                    {r.note ? ` · ${r.note}` : ""}
                  </Text>
                </View>
              </View>
            </Card>
          ))}
          {totaleRinnovi > 0 ? (
            <Card testID="veicolo-totale-rinnovi">
              <Text style={styles.total}>Totale spese veicolo: {eur(totaleRinnovi)}</Text>
            </Card>
          ) : null}
        </View>
      )}

      <VehicleService key={`${v.km}-${v.last_service_km}-${v.service_interval_km}-${v.service_date ?? ""}`} vehicle={v} />
      <VehicleCosts vehicleId={id} />
      <Button label="Magazzino del mezzo" icon="package-variant" onPress={() => router.push(`/furgone/${id}`)} testID="veicolo-magazzino-button" />
      <Button label="Modifica dati veicolo" variant="secondary" icon="pencil" onPress={() => setEditMode(true)} testID="veicolo-edit-toggle-button" />
      </ScrollView>

      <RenewalSheet
        visible={renewalSheet}
        onClose={() => setRenewalSheet(false)}
        vehicleId={id}
      />

      <DeadlineSheet visible={deadlineSheet} onClose={() => setDeadlineSheet(false)} vehicle={v} />

      <ConfirmDialog
        visible={confirmDelete}
        title="Eliminare il veicolo?"
        message={`${v.name} verrà rimosso dalla flotta aziendale.`}
        onConfirm={() => del.mutate()}
        onCancel={() => setConfirmDelete(false)}
        loading={del.isPending}
      />
    </Screen>
  );
}

function RenewalSheet({ visible, onClose, vehicleId }: { visible: boolean; onClose: () => void; vehicleId: string }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const styles = useStyles();
  const [tipo, setTipo] = useState("assicurazione");
  const [data, setData] = useState<string | null>(todayStr());
  const [costo, setCosto] = useState("");
  const [pagato, setPagato] = useState(true);
  const [sheetError, setSheetError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTipo("assicurazione");
      setData(todayStr());
      setCosto("");
      setPagato(true);
      setSheetError(null);
    }
  }, [visible]);

  const renew = useMutation({
    mutationFn: () => api.post<Vehicle>(`/api/vehicles/${vehicleId}/renewals`, { tipo, data, costo: parseImporto(costo) || 0, pagato, note: "" }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Rinnovo registrato");
      onClose();
    },
    onError: (e) => setSheetError(e instanceof Error ? e.message : "Errore"),
  });

  const submit = () => {
    if (!isValidDateStr(data)) {
      setSheetError("Data non valida");
      return;
    }
    setSheetError(null);
    renew.mutate();
  };

  return (
    <RenewalModal visible={visible} onClose={onClose} title="Registra rinnovo">
      <View style={{ gap: spacing.sm }}>
        <Text style={styles.label}>Tipo</Text>
        <View style={styles.chipWrap}>
          {RENEWAL_TYPES.map((t) => (
            <Chip key={t} label={RENEWAL_LABELS[t]} selected={tipo === t} onPress={() => setTipo(t)} testID={`renewal-tipo-${t}`} />
          ))}
        </View>
      </View>
      <DateField label={tipo === "manutenzione" ? "Data" : "Nuova scadenza (diventa la data sul mezzo)"} testID="renewal-input-data" value={data} onChange={setData} />
      <Input label="Costo (€)" testID="renewal-input-costo" value={costo} onChangeText={setCosto} keyboardType="decimal-pad" placeholder="0,00" />
      <SwitchRow label="Pagato" value={pagato} onChange={setPagato} testID="renewal-switch-pagato" />
      {sheetError ? (
        <Text style={styles.sheetErrorText} testID="renewal-error">
          {sheetError}
        </Text>
      ) : null}
      <View style={styles.sheetActions}>
        <Button label="Annulla" variant="secondary" onPress={onClose} testID="renewal-cancel-button" style={{ flex: 1 }} />
        <Button label="Salva rinnovo" onPress={submit} loading={renew.isPending} testID="renewal-save-button" style={{ flex: 2 }} />
      </View>
    </RenewalModal>
  );
}

// Scadenze del mezzo (revisione, bollo, assicurazione): si impostano e si correggono qui, salvate subito sul mezzo
function DeadlineSheet({ visible, onClose, vehicle }: { visible: boolean; onClose: () => void; vehicle: Vehicle }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const styles = useStyles();
  const [dates, setDates] = useState<Record<string, string | null>>({});
  const [sheetError, setSheetError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setDates({ revisione_expiry: vehicle.revisione_expiry ?? null, bollo_expiry: vehicle.bollo_expiry ?? null, insurance_expiry: vehicle.insurance_expiry ?? null });
      setSheetError(null);
    }
  }, [visible, vehicle.revisione_expiry, vehicle.bollo_expiry, vehicle.insurance_expiry]);

  const saveDates = useMutation({
    mutationFn: () => api.patch<Vehicle>(`/api/vehicles/${vehicle.id}`, dates),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Scadenze salvate");
      onClose();
    },
    onError: (e) => setSheetError(e instanceof Error ? e.message : "Errore di salvataggio"),
  });

  const submit = () => {
    const bad = Object.values(dates).some((d) => d && !isValidDateStr(d));
    if (bad) return setSheetError("Data non valida (formato AAAA-MM-GG)");
    setSheetError(null);
    saveDates.mutate();
  };

  return (
    <RenewalModal visible={visible} onClose={onClose} title="Scadenze del mezzo">
      <DateField label="Scadenza revisione" testID="deadline-input-revisione" value={dates.revisione_expiry ?? null} onChange={(d) => setDates((x) => ({ ...x, revisione_expiry: d }))} />
      <DateField label="Scadenza bollo" testID="deadline-input-bollo" value={dates.bollo_expiry ?? null} onChange={(d) => setDates((x) => ({ ...x, bollo_expiry: d }))} />
      <DateField label="Scadenza assicurazione" testID="deadline-input-assicurazione" value={dates.insurance_expiry ?? null} onChange={(d) => setDates((x) => ({ ...x, insurance_expiry: d }))} />
      {sheetError ? (
        <Text style={styles.sheetErrorText} testID="deadline-error">
          {sheetError}
        </Text>
      ) : null}
      <View style={styles.sheetActions}>
        <Button label="Annulla" variant="secondary" onPress={onClose} testID="deadline-cancel-button" style={{ flex: 1 }} />
        <Button label="Salva scadenze" onPress={submit} loading={saveDates.isPending} testID="deadline-save-button" style={{ flex: 2 }} />
      </View>
    </RenewalModal>
  );
}

// Modal bottom-sheet condiviso per il form rinnovo
function RenewalModal({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <View style={[styles.sheetPanel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
          <Text style={styles.sheetTitle}>{title}</Text>
          {children}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.md },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  deadlineRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.xs },
  deadlineLabel: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  link: { color: colors.brandPrimary, fontSize: fontSizes.base, fontWeight: "600" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  total: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  emptyCard: { alignItems: "center", paddingVertical: spacing.xl },
  hintCard: { margin: spacing.lg, alignItems: "center", gap: spacing.md, padding: spacing.xl },
  hintText: { color: colors.onSurfaceSecondary, fontSize: fontSizes.base, textAlign: "center" },
  errorText: { color: colors.error, fontSize: fontSizes.sm, marginTop: -8 },
  sheetErrorText: { color: colors.error, fontSize: fontSizes.sm },
  label: { fontSize: fontSizes.sm, color: colors.muted, fontWeight: "600" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  sheetOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  sheetPanel: { borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, paddingTop: spacing.lg, paddingHorizontal: spacing.lg, gap: spacing.md, maxHeight: "90%", paddingBottom: spacing.xxxl },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: fontSizes.xl, color: colors.onSurface, textTransform: "uppercase" },
  sheetActions: { flexDirection: "row", gap: spacing.md, paddingTop: spacing.sm },
}));
