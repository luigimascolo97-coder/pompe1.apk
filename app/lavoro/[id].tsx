import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { isValidDateStr, JOB_STATUS_LABELS, parseImporto, PRIORITY_LABELS, todayStr, WORK_TYPE_LABELS } from "@/src/lib/format";
import type { Customer, Job } from "@/src/lib/types";
import {
  Button,
  Card,
  Chip,
  ChipRow,
  ConfirmDialog,
  DateField,
  Header,
  IconButton,
  Input,
  LoadingView,
  MaterialCommunityIcons,
  Screen,
  SelectSheet,
} from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { JobVanSection } from "@/src/components/job-van";
import { JobBenchPhotos } from "@/src/components/bench-photos";
import { FaultHistory } from "@/src/components/fault-history";
import { JobCalibrationSection, JobInvoiceSection, JobPartsSection, VatBreakdown } from "@/src/components/job-extras";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

const WORK_TYPES = ["pompa", "iniettori", "iniettore_pompa", "turbo", "manutenzione", "altro"];
const PRIORITIES = ["urgente", "alta", "normale", "bassa"];
const STATUSES = ["da_fare", "in_corso", "in_sospeso", "collaudo", "completato", "consegnato"];

interface JobFormState {
  customer_id: string | null;
  vehicle: string;
  plate: string;
  work_type: string;
  description: string;
  scheduled_date: string | null;
  priority: string;
  price: string;
  notes: string;
  pump_code: string;
  labor_hours: string;
  external_costs: string;
  fault: string;
  error_codes: string;
  solution: string;
}

const emptyForm = (): JobFormState => ({
  customer_id: null,
  vehicle: "",
  plate: "",
  work_type: "pompa",
  description: "",
  scheduled_date: todayStr(),
  priority: "normale",
  price: "",
  notes: "",
  pump_code: "",
  labor_hours: "",
  external_costs: "",
  fault: "",
  error_codes: "",
  solution: "",
});

export default function LavoroRoute() {
  return (
    <Protected>
      <LavoroScreen />
    </Protected>
  );
}

function LavoroScreen() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const isNew = !id || id === "nuova";
  const router = useRouter();
  const isAdminUser = useAuth().user?.role === "admin";
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useStyles();

  const [form, setForm] = useState<JobFormState>(() => ({
    ...emptyForm(),
    scheduled_date: date && isValidDateStr(date) ? date : todayStr(),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [customerPicker, setCustomerPicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const jobQ = useQuery({ queryKey: ["job", id], queryFn: () => api.get<Job>(`/api/jobs/${id}`), enabled: !isNew });
  const customersQ = useQuery({ queryKey: ["customers"], queryFn: () => api.get<Customer[]>("/api/customers") });

  useEffect(() => {
    if (!isNew && jobQ.data) {
      const j = jobQ.data;
      setForm({
        customer_id: j.customer_id,
        vehicle: j.vehicle ?? "",
        plate: j.plate ?? "",
        work_type: j.work_type ?? "altro",
        description: j.description ?? "",
        scheduled_date: j.scheduled_date ?? null,
        priority: j.priority ?? "normale",
        price: j.price ? String(j.price) : "",
        notes: j.notes ?? "",
        pump_code: j.pump_code ?? "",
        labor_hours: j.labor_hours != null ? String(j.labor_hours).replace(".", ",") : "",
        external_costs: j.external_costs ? String(j.external_costs).replace(".", ",") : "",
        fault: j.fault ?? "",
        error_codes: (j.error_codes ?? []).join(", "),
        solution: j.solution ?? "",
      });
    }
  }, [isNew, jobQ.data]);

  const set = <K extends keyof JobFormState>(key: K, value: JobFormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const customerOptions = (customersQ.data ?? []).map((c) => ({
    value: c.id,
    label: c.name,
    sub: [c.kind === "piva" ? "P.IVA" : "Privato", c.company, c.phone].filter(Boolean).join(" · "),
    search: [c.email, c.piva, c.cf, c.address].filter(Boolean).join(" "),
  }));
  const estimate = parseImporto(form.price) || 0;
  // cliente creato da qui: al ritorno viene selezionato in automatico
  const knownCustomers = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!knownCustomers.current || !customersQ.data) return;
    const added = customersQ.data.find((c) => !knownCustomers.current!.has(c.id));
    if (added) {
      knownCustomers.current = null;
      set("customer_id", added.id);
    }
  }, [customersQ.data]);
  const selectedCustomer = (customersQ.data ?? []).find((c) => c.id === form.customer_id);

  const buildPayload = () => ({
    customer_id: form.customer_id!,
    vehicle: form.vehicle.trim(),
    plate: form.plate.trim().toUpperCase(),
    work_type: form.work_type,
    description: form.description.trim(),
    scheduled_date: form.scheduled_date,
    priority: form.priority,
    price: parseImporto(form.price) || 0,
    notes: form.notes.trim(),
    pump_code: form.pump_code.replace(/\s+/g, "").toUpperCase(),
    labor_hours: form.labor_hours.trim() ? parseImporto(form.labor_hours) || 0 : null,
    external_costs: parseImporto(form.external_costs) || 0,
    fault: form.fault.trim(),
    error_codes: form.error_codes.split(/[,;\n]+/).map((c) => c.trim().toUpperCase()).filter(Boolean),
    solution: form.solution.trim(),
  });

  const save = useMutation({
    mutationFn: async () => {
      const payload = buildPayload();
      return isNew ? api.post<Job>("/api/jobs", payload) : api.patch<Job>(`/api/jobs/${id}`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show(isNew ? "Ordine di lavoro creato" : "Ordine aggiornato");
      safeBack(router);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore di salvataggio", "error"),
  });

  const setStatus = useMutation({
    mutationFn: (status: string) => api.patch<Job>(`/api/jobs/${id}`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Stato aggiornato");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const del = useMutation({
    mutationFn: () => api.delete(`/api/jobs/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Ordine eliminato");
      safeBack(router);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const submit = () => {
    const errs: Record<string, string> = {};
    if (!form.customer_id) errs.customer_id = "Seleziona un cliente";
    if (form.scheduled_date && !isValidDateStr(form.scheduled_date)) errs.scheduled_date = "Data non valida";
    const price = parseImporto(form.price);
    if (form.price.trim() && isNaN(price)) errs.price = "Importo non valido";
    setErrors(errs);
    if (Object.keys(errs).length === 0) save.mutate();
  };

  const noCustomers = !customersQ.isLoading && (customersQ.data ?? []).length === 0;

  return (
    <Screen testID="lavoro-form-screen">
      <Header
        title={isNew ? "Nuovo lavoro" : "Ordine di lavoro"}
        subtitle={
          isNew
            ? "Pompe & iniettori"
            : `${jobQ.data?.customer_name ?? ""}${jobQ.data ? ` · ${(customersQ.data ?? []).find((c) => c.id === jobQ.data!.customer_id)?.kind === "piva" ? "P.IVA" : "Privato"}` : ""}`
        }
        onBack={() => safeBack(router)}
        right={isNew || !isAdminUser ? undefined : <IconButton icon="trash-can-outline" onPress={() => setConfirmDelete(true)} tone="danger" testID="lavoro-delete-button" />}
      />

      {jobQ.isLoading && !isNew ? (
        <LoadingView />
      ) : !isNew && (jobQ.isError || !jobQ.data) ? (
        <Card style={styles.hintCard}>
          <Text style={styles.hintText}>Impossibile caricare il lavoro (forse è stato eliminato).</Text>
          <Button label="Riprova" variant="secondary" onPress={() => jobQ.refetch()} testID="lavoro-retry-button" />
        </Card>
      ) : noCustomers ? (
        <Card style={styles.hintCard}>
          <MaterialCommunityIcons name="account-multiple-outline" size={24} color={colors.brandPrimary} />
          <Text style={styles.hintText}>Prima di creare un lavoro, aggiungi un cliente alla rubrica.</Text>
          <Button label="Aggiungi cliente" icon="plus" onPress={() => router.push("/cliente/nuova")} testID="lavoro-goto-cliente-button" />
        </Card>
      ) : (
        <>
          <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={90} keyboardShouldPersistTaps="handled">
            {!isNew && jobQ.data ? (
              <View style={styles.statusBlock}>
                <Text style={styles.sectionLabel}>Stato — tocca per aggiornare</Text>
                <ChipRow testID="lavoro-status-chips">
                  {STATUSES.map((s) => (
                    <Chip key={s} label={JOB_STATUS_LABELS[s]} selected={jobQ.data!.status === s} onPress={() => (jobQ.data!.status === s ? undefined : setStatus.mutate(s))} testID={`lavoro-status-${s}`} />
                  ))}
                </ChipRow>
              </View>
            ) : null}

            <View>
              <Text style={styles.label}>Cliente *</Text>
              <View style={styles.customerRow}>
                <Pressable onPress={() => setCustomerPicker(true)} style={[styles.selectButton, { flex: 1 }]} testID="lavoro-customer-select">
                  <MaterialCommunityIcons name="magnify" size={20} color={colors.muted} />
                  <Text style={[styles.selectText, { color: selectedCustomer ? colors.onSurface : colors.muted }]} numberOfLines={1}>
                    {selectedCustomer ? selectedCustomer.name : "Cerca cliente per nome, telefono…"}
                  </Text>
                  <MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} />
                </Pressable>
                {selectedCustomer ? (
                  <IconButton icon="pencil-outline" tone="brand" onPress={() => router.push(`/cliente/${selectedCustomer.id}`)} testID="lavoro-customer-edit" />
                ) : null}
                <IconButton
                  icon="account-plus-outline"
                  onPress={() => {
                    knownCustomers.current = new Set((customersQ.data ?? []).map((c) => c.id));
                    router.push("/cliente/nuova");
                  }}
                  testID="lavoro-customer-new"
                />
              </View>
              {selectedCustomer && (selectedCustomer.phone || selectedCustomer.company) ? (
                <Text style={styles.hintSmall} testID="lavoro-customer-info">
                  {[selectedCustomer.company, selectedCustomer.phone].filter(Boolean).join(" · ")}
                </Text>
              ) : null}
              {errors.customer_id ? <Text style={styles.errorText}>{errors.customer_id}</Text> : null}
            </View>

            <View>
              <Text style={styles.label}>Tipo lavoro</Text>
              <View style={styles.chipWrap}>
                {WORK_TYPES.map((t) => (
                  <Chip key={t} label={WORK_TYPE_LABELS[t]} selected={form.work_type === t} onPress={() => set("work_type", t)} testID={`lavoro-tipo-${t}`} />
                ))}
              </View>
            </View>

            <Input label="Veicolo (marca/modello)" testID="lavoro-input-veicolo" value={form.vehicle} onChangeText={(v) => set("vehicle", v)} placeholder="Es. Fiat Ducato 2.3 MJT" />
            <Input label="Targa" testID="lavoro-input-targa" value={form.plate} onChangeText={(v) => set("plate", v)} autoCapitalize="characters" placeholder="AB123CD" />
            <Input label="Codice pompa (per la tabella di taratura)" testID="lavoro-input-codice-pompa" value={form.pump_code} onChangeText={(v) => set("pump_code", v)} autoCapitalize="characters" placeholder="Es. 3942F210" />
            <Input label="Descrizione intervento" testID="lavoro-input-descrizione" value={form.description} onChangeText={(v) => set("description", v)} multiline placeholder="Es. Revisione pompa iniettore Bosch…" />

            <DateField label="Data programmata" testID="lavoro-input-data" value={form.scheduled_date} onChange={(v) => set("scheduled_date", v)} />

            <View>
              <Text style={styles.label}>Priorità</Text>
              <View style={styles.chipWrap}>
                {PRIORITIES.map((p) => (
                  <Chip key={p} label={PRIORITY_LABELS[p]} selected={form.priority === p} onPress={() => set("priority", p)} testID={`lavoro-priorita-${p}`} />
                ))}
              </View>
            </View>

            <View style={{ gap: spacing.xs }}>
              <Input label="Prezzo stimato (€, IVA esclusa · ricambi e manodopera inclusi)" testID="lavoro-input-prezzo" value={form.price} onChangeText={(v) => set("price", v)} keyboardType="decimal-pad" placeholder="0,00" error={errors.price} />
              {estimate > 0 ? <VatBreakdown net={estimate} testID="lavoro-iva" /> : null}
            </View>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Input label="Ore manodopera" testID="lavoro-input-ore" value={form.labor_hours} onChangeText={(v) => set("labor_hours", v)} keyboardType="decimal-pad" placeholder="Es. 3,5" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Costi esterni (€)" testID="lavoro-input-costi-esterni" value={form.external_costs} onChangeText={(v) => set("external_costs", v)} keyboardType="decimal-pad" placeholder="0,00" />
              </View>
            </View>
            <Input label="Note" testID="lavoro-input-note" value={form.notes} onChangeText={(v) => set("notes", v)} multiline placeholder="Note interne…" />

            <View style={styles.faultBox}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm }}>
                <MaterialCommunityIcons name="car-wrench" size={20} color={colors.brandPrimary} />
                <Text style={[styles.label, { marginBottom: 0 }]}>Guasto e soluzione · Diesel AI li impara</Text>
              </View>
              <Input label="Difetto riscontrato" testID="lavoro-input-difetto" value={form.fault} onChangeText={(v) => set("fault", v)} multiline placeholder="Es. Non parte a caldo, fumo nero, perde potenza…" />
              <Input label="Codici errore centralina" testID="lavoro-input-codici-errore" value={form.error_codes} onChangeText={(v) => set("error_codes", v)} autoCapitalize="characters" placeholder="Es. P0087, P0093" />
              <Input label="Soluzione" testID="lavoro-input-soluzione" value={form.solution} onChangeText={(v) => set("solution", v)} multiline placeholder="Es. Sostituita valvola regolatrice pressione rail…" />
            </View>
            <FaultHistory plate={form.plate} excludeJobId={isNew ? undefined : id} />

            {!isNew && jobQ.data ? (
              <>
                <JobCalibrationSection code={jobQ.data.pump_code ?? ""} />
                <JobBenchPhotos job={jobQ.data} />
                <JobPartsSection job={jobQ.data} />
                <JobVanSection job={jobQ.data} />
                <JobInvoiceSection
                  job={jobQ.data}
                  beforeCreate={async () => {
                    const price = parseImporto(form.price);
                    if (form.price.trim() && isNaN(price)) throw new Error("Prezzo non valido");
                    // salva le modifiche non salvate (es. prezzo) prima di fatturare
                    await api.patch<Job>(`/api/jobs/${id}`, buildPayload());
                  }}
                />
              </>
            ) : null}

            <View style={{ height: 120 + insets.bottom }} />
          </KeyboardAwareScrollView>

          <KeyboardStickyView style={styles.sticky} offset={{ closed: 0, opened: -12 }}>
            <Button label={isNew ? "Crea ordine" : "Salva modifiche"} onPress={submit} loading={save.isPending} full testID="lavoro-save-button" />
          </KeyboardStickyView>
        </>
      )}

      <SelectSheet
        visible={customerPicker}
        title="Seleziona cliente"
        options={customerOptions}
        value={form.customer_id}
        onSelect={(v) => set("customer_id", v)}
        onClose={() => setCustomerPicker(false)}
        searchable
        searchPlaceholder="Cerca per nome, azienda, telefono…"
        testID="lavoro-customer-picker"
      />
      <ConfirmDialog
        visible={confirmDelete}
        title="Eliminare l'ordine?"
        message="L'ordine di lavoro verrà rimosso dall'elenco attivo."
        onConfirm={() => del.mutate()}
        onCancel={() => setConfirmDelete(false)}
        loading={del.isPending}
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.md },
  statusBlock: { gap: spacing.xs },
  sectionLabel: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  faultBox: { gap: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, backgroundColor: colors.surfaceSecondary },
  label: { fontSize: fontSizes.sm, color: colors.muted, marginBottom: 6, fontWeight: "600" },
  selectButton: {
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: colors.surfaceTertiary,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  selectText: { fontSize: fontSizes.lg, flex: 1 },
  customerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  hintSmall: { color: colors.muted, fontSize: fontSizes.sm, marginTop: 4 },
  errorText: { color: colors.error, fontSize: fontSizes.sm, marginTop: 4 },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
  hintCard: { margin: spacing.lg, alignItems: "center", gap: spacing.md, padding: spacing.xl },
  hintText: { color: colors.onSurfaceSecondary, fontSize: fontSizes.base, textAlign: "center" },
}));
