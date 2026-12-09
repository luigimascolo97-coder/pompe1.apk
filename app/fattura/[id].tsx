import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import MaterialCommunityIcons from "@react-native-vector-icons/material-design-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import {
  addDaysStr,
  daysUntil,
  eur,
  fmtDate,
  giorniTone,
  giorniLabel,
  INVOICE_STATUS_LABELS,
  isValidDateStr,
  PAY_METHOD_LABELS,
  parseImporto,
  todayStr,
} from "@/src/lib/format";
import type { Customer, Invoice, Settings } from "@/src/lib/types";
import { formatIban, sendPaymentReminder } from "@/src/lib/whatsapp";
import { openAuthedFile } from "@/src/lib/files";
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
  MiniBar,
  Screen,
  SectionTitle,
  SelectSheet,
} from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

const METHODS = ["contanti", "bonifico", "carta", "assegno", "altro"];

export default function FatturaRoute() {
  return (
    <Protected>
      <FatturaScreen />
    </Protected>
  );
}

function FatturaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = !id || id === "nuova";
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const { colors } = useTheme();

  // --- create/edit form state
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [issueDate, setIssueDate] = useState<string | null>(todayStr());
  const [dueDate, setDueDate] = useState<string | null>(addDaysStr(todayStr(), 30));
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [customerPicker, setCustomerPicker] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [paySheet, setPaySheet] = useState(false);

  const invoiceQ = useQuery({ queryKey: ["invoice", id], queryFn: () => api.get<Invoice>(`/api/invoices/${id}`), enabled: !isNew });
  const customersQ = useQuery({ queryKey: ["customers"], queryFn: () => api.get<Customer[]>("/api/customers") });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });
  const officina = settingsQ.data;

  const inv = invoiceQ.data;

  useEffect(() => {
    if (!isNew && inv) {
      setCustomerId(inv.customer_id ?? null);
      setIssueDate(inv.issue_date ?? todayStr());
      setDueDate(inv.due_date ?? addDaysStr(todayStr(), 30));
      setAmount(String(inv.amount ?? ""));
      setNotes(inv.notes ?? "");
    }
  }, [isNew, inv]);

  const customerOptions = (customersQ.data ?? []).map((c) => ({ value: c.id, label: c.name, sub: c.company || c.phone || undefined }));
  const selectedCustomer = (customersQ.data ?? []).find((c) => c.id === customerId);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        customer_id: customerId,
        issue_date: issueDate,
        due_date: dueDate,
        amount: parseImporto(amount),
        notes: notes.trim(),
      };
      return isNew ? api.post<Invoice>("/api/invoices", payload) : api.patch<Invoice>(`/api/invoices/${id}`, payload);
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries();
      toast.show(isNew ? `Fattura ${data.number} emessa` : "Fattura aggiornata");
      if (isNew) safeBack(router);
      else setEditMode(false);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore di salvataggio", "error"),
  });

  const del = useMutation({
    mutationFn: () => api.delete(`/api/invoices/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Fattura eliminata");
      safeBack(router);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!customerId) errs.customer_id = "Seleziona un cliente";
    if (!isValidDateStr(issueDate)) errs.issue_date = "Data non valida";
    if (!isValidDateStr(dueDate)) errs.due_date = "Data non valida";
    const amt = parseImporto(amount);
    if (!amount.trim() || isNaN(amt) || amt <= 0) errs.amount = "Inserisci un importo valido";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ---------------------------------------------------------------
  // CREATE
  // ---------------------------------------------------------------
  if (isNew) {
    const noCustomers = !customersQ.isLoading && (customersQ.data ?? []).length === 0;
    return (
      <Screen testID="fattura-form-screen">
        <Header title="Nuova fattura" subtitle="Numero assegnato automaticamente" onBack={() => safeBack(router)} />
        {noCustomers ? (
          <Card style={styles.hintCard}>
            <Text style={styles.hintText}>Prima di emettere una fattura, aggiungi un cliente.</Text>
            <Button label="Aggiungi cliente" icon="plus" onPress={() => router.push("/cliente/nuova")} testID="fattura-goto-cliente-button" />
          </Card>
        ) : (
          <>
            <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={90} keyboardShouldPersistTaps="handled">
              <View>
                <Text style={styles.label}>Cliente *</Text>
                <Pressable onPress={() => setCustomerPicker(true)} style={styles.selectButton} testID="fattura-customer-select">
                  <Text style={[styles.selectText, { color: selectedCustomer ? colors.onSurface : colors.muted }]} numberOfLines={1}>
                    {selectedCustomer ? selectedCustomer.name : "Seleziona cliente"}
                  </Text>
                  <MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} />
                </Pressable>
                {errors.customer_id ? <Text style={styles.errorText}>{errors.customer_id}</Text> : null}
              </View>
              <DateField label="Data emissione" testID="fattura-input-emissione" value={issueDate} onChange={setIssueDate} />
              <DateField label="Scadenza pagamento" testID="fattura-input-scadenza" value={dueDate} onChange={setDueDate} />
              <Input label="Importo (€) *" testID="fattura-input-importo" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0,00" error={errors.amount} />
              <Input label="Note" testID="fattura-input-note" value={notes} onChangeText={setNotes} multiline placeholder="Descrizione lavori, numero ordine…" />
              <View style={{ height: 120 + insets.bottom }} />
            </KeyboardAwareScrollView>
            <KeyboardStickyView style={styles.sticky} offset={{ closed: 0, opened: -12 }}>
              <Button label="Emetti fattura" onPress={() => validate() && save.mutate()} loading={save.isPending} full testID="fattura-save-button" />
            </KeyboardStickyView>
            <SelectSheet visible={customerPicker} title="Seleziona cliente" options={customerOptions} value={customerId} onSelect={setCustomerId} onClose={() => setCustomerPicker(false)} testID="fattura-customer-picker" />
          </>
        )}
      </Screen>
    );
  }

  // ---------------------------------------------------------------
  // DETAIL
  // ---------------------------------------------------------------
  if (invoiceQ.isLoading) {
    return (
      <Screen testID="fattura-detail-screen">
        <LoadingView />
      </Screen>
    );
  }
  if (invoiceQ.isError || !inv) {
    return (
      <Screen testID="fattura-detail-screen">
        <Header title="Fattura" onBack={() => safeBack(router)} />
        <Card style={styles.hintCard}>
          <Text style={styles.hintText}>Impossibile caricare la fattura.</Text>
          <Button label="Riprova" variant="secondary" onPress={() => invoiceQ.refetch()} testID="fattura-retry-button" />
        </Card>
      </Screen>
    );
  }

  const remaining = Math.max(inv.amount - inv.paid_amount, 0);
  const customerPhone = (customersQ.data ?? []).find((c) => c.id === inv.customer_id)?.phone ?? "";
  const giorni = daysUntil(inv.due_date);
  const tone = giorniTone(giorni);
  const statusTone = inv.status === "pagata" ? "success" : inv.status === "scaduta" ? "error" : "warning";

  return (
    <Screen testID="fattura-detail-screen">
      <Header
        title={inv.number}
        subtitle={inv.customer_name}
        onBack={() => safeBack(router)}
        right={isAdmin ? <IconButton icon="trash-can-outline" onPress={() => setConfirmDelete(true)} tone="danger" testID="fattura-delete-button" /> : undefined}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card testID="fattura-summary-card">
          <View style={styles.rowBetween}>
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <Badge label={INVOICE_STATUS_LABELS[inv.status] ?? String(inv.status)} tone={statusTone} testID="fattura-status-badge" />
                {inv.source === "esterna" ? <Badge label="Importata" tone="info" testID="fattura-imported-badge" /> : null}
              </View>
              <Text style={styles.amountBig}>{eur(inv.amount)}</Text>
              <Text style={styles.sub}>Pagato {eur(inv.paid_amount)}</Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 4 }}>
              <Text style={styles.subLabel}>Scadenza</Text>
              <Text style={styles.sub}>{fmtDate(inv.due_date)}</Text>
              {inv.status !== "pagata" && tone ? <Badge label={giorni !== null ? giorniLabel(giorni) : "—"} tone={tone} testID="fattura-scadenza-badge" /> : null}
            </View>
          </View>
          <View style={styles.barRow}>
            <MiniBar ratio={inv.amount > 0 ? inv.paid_amount / inv.amount : 0} tone="success" />
            <Text style={styles.saldo}>{inv.status === "pagata" ? "Saldata" : `Saldo ${eur(remaining)}`}</Text>
          </View>
        </Card>

        <Card testID="fattura-emittente-card">
          <Text style={styles.subLabel}>Emessa da</Text>
          {officina?.name ? (
            <>
              <Text style={styles.emittente}>{officina.name}</Text>
              {officina.piva ? <Text style={styles.sub}>P.IVA {officina.piva}</Text> : null}
              {officina.address ? <Text style={styles.sub}>{officina.address}</Text> : null}
              {officina.iban ? <Text style={styles.sub}>IBAN {formatIban(officina.iban)}</Text> : null}
            </>
          ) : (
            <Pressable onPress={() => router.push("/officina")} testID="fattura-setup-officina" accessibilityRole="button">
              <Text style={[styles.sub, { color: colors.brandPrimary }]}>{"Imposta i dati dell'officina (nome, P.IVA, IBAN) ›"}</Text>
            </Pressable>
          )}
        </Card>

        <Card testID="fattura-info-card">
          <InfoRow label="Cliente" value={inv.customer_name} />
          <InfoRow label="Emissione" value={fmtDate(inv.issue_date)} />
          <InfoRow label="Scadenza" value={fmtDate(inv.due_date)} />
          {inv.notes ? <InfoRow label="Note" value={inv.notes} /> : null}
        </Card>

        <View>
          <SectionTitle>Pagamenti ({inv.payments.length})</SectionTitle>
          {inv.payments.length === 0 ? (
            <Card style={styles.emptyPayments}>
              <Text style={styles.sub}>Nessun pagamento registrato</Text>
            </Card>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {inv.payments.map((p) => (
                <Card key={p.id} testID={`payment-row-${p.id}`}>
                  <View style={styles.rowBetween}>
                    <View>
                      <Text style={styles.paymentAmount}>{eur(p.amount)}</Text>
                      <Text style={styles.sub}>
                        {fmtDate(p.date)} · {PAY_METHOD_LABELS[p.method] ?? p.method}
                        {p.note ? ` · ${p.note}` : ""}
                      </Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
                  </View>
                </Card>
              ))}
            </View>
          )}
        </View>

        {editMode ? (
          <View style={styles.editBlock}>
            <SectionTitle>Modifica dati</SectionTitle>
            <DateField label="Data emissione" testID="fattura-edit-emissione" value={issueDate} onChange={setIssueDate} />
            <DateField label="Scadenza" testID="fattura-edit-scadenza" value={dueDate} onChange={setDueDate} />
            <Input label="Importo (€)" testID="fattura-edit-importo" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={errors.amount} />
            <Input label="Note" testID="fattura-edit-note" value={notes} onChangeText={setNotes} multiline />
            <Button label="Salva modifiche" onPress={() => (validate() ? save.mutate() : undefined)} loading={save.isPending} full testID="fattura-edit-save-button" />
          </View>
        ) : (
          <Button label="Modifica dati fattura" variant="secondary" icon="pencil" onPress={() => setEditMode(true)} testID="fattura-edit-toggle-button" />
        )}

        {inv.status !== "pagata" ? (
          <Button label="Registra pagamento" icon="cash-check" onPress={() => setPaySheet(true)} testID="fattura-pay-button" />
        ) : null}

        {inv.status !== "pagata" && customerPhone ? (
          <Button
            label={inv.status === "scaduta" ? "Sollecita su WhatsApp" : "Promemoria WhatsApp"}
            icon="whatsapp"
            variant={inv.status === "scaduta" ? "danger" : "secondary"}
            onPress={() => sendPaymentReminder(inv, customerPhone, officina)}
            testID="fattura-whatsapp-reminder-button"
          />
        ) : inv.status !== "pagata" ? (
          <Text style={styles.sub} testID="fattura-no-phone-hint">
            Aggiungi un telefono al cliente per inviare il promemoria WhatsApp.
          </Text>
        ) : null}

        {inv.has_attachment ? (
          <Button label="Apri PDF fattura" icon="file-pdf-box" variant="secondary" onPress={() => openAuthedFile(`/api/invoices/${inv.id}/pdf`)} testID="fattura-open-pdf-button" />
        ) : null}

        {inv.job_id ? (
          <Button label="Apri lavoro collegato" icon="wrench-outline" variant="ghost" onPress={() => router.push(`/lavoro/${inv.job_id}`)} testID="fattura-open-job-button" />
        ) : null}

        <View style={{ height: insets.bottom + 32 }} />
      </ScrollView>

      <PaymentSheet visible={paySheet} onClose={() => setPaySheet(false)} invoice={inv} />
      <ConfirmDialog
        visible={confirmDelete}
        title="Eliminare la fattura?"
        message={`La fattura ${inv.number} verrà rimossa dal registro.`}
        onConfirm={() => del.mutate()}
        onCancel={() => setConfirmDelete(false)}
        loading={del.isPending}
      />
    </Screen>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function PaymentSheet({ visible, onClose, invoice }: { visible: boolean; onClose: () => void; invoice: Invoice | null }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const styles = useStyles();
  const { colors } = useTheme();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState<string | null>(todayStr());
  const [method, setMethod] = useState("contanti");
  const [note, setNote] = useState("");
  const [sheetError, setSheetError] = useState<string | null>(null);
  const remaining = invoice ? Math.max(invoice.amount - invoice.paid_amount, 0) : 0;

  useEffect(() => {
    if (visible && invoice) {
      setAmount(remaining ? remaining.toFixed(2).replace(".", ",") : "");
      setDate(todayStr());
      setMethod("contanti");
      setNote("");
      setSheetError(null);
    }
  }, [visible, invoice, remaining]);

  const pay = useMutation({
    mutationFn: () =>
      api.post<Invoice>(`/api/invoices/${invoice!.id}/payments`, { amount: parseImporto(amount), date, method, note: note.trim() }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Pagamento registrato");
      onClose();
    },
    onError: (e) => setSheetError(e instanceof Error ? e.message : "Errore registrazione"),
  });

  const submit = () => {
    const amt = parseImporto(amount);
    if (!amount.trim() || isNaN(amt) || amt <= 0) {
      setSheetError("Inserisci un importo valido");
      return;
    }
    if (amt > remaining + 0.005) {
      setSheetError(`L'importo supera il saldo residuo (${eur(remaining)})`);
      return;
    }
    if (!isValidDateStr(date)) {
      setSheetError("Data non valida");
      return;
    }
    setSheetError(null);
    pay.mutate();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <View style={[styles.sheetPanel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
          <Text style={styles.sheetTitle}>Registra pagamento</Text>
          <KeyboardAwareScrollView bottomOffset={16} keyboardShouldPersistTaps="handled">
            <Input label={`Importo (€) — saldo ${eur(remaining)}`} testID="payment-input-amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0,00" />
            <DateField label="Data pagamento" testID="payment-input-date" value={date} onChange={setDate} />
            <View style={{ gap: spacing.sm, marginVertical: spacing.md }}>
              <Text style={styles.label}>Metodo</Text>
              <View style={styles.chipWrap}>
                {METHODS.map((m) => (
                  <Chip key={m} label={PAY_METHOD_LABELS[m]} selected={method === m} onPress={() => setMethod(m)} testID={`payment-method-${m}`} />
                ))}
              </View>
            </View>
            <Input label="Note" testID="payment-input-note" value={note} onChangeText={setNote} placeholder="Opzionale" />
            {sheetError ? (
              <Text style={styles.errorText} testID="payment-error">
                {sheetError}
              </Text>
            ) : null}
          </KeyboardAwareScrollView>
          <View style={styles.sheetActions}>
            <Button label="Annulla" variant="secondary" onPress={onClose} testID="payment-cancel-button" style={{ flex: 1 }} />
            <Button label="Salva pagamento" onPress={submit} loading={pay.isPending} testID="payment-save-button" style={{ flex: 2 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  content: { padding: spacing.lg, gap: spacing.lg },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  amountBig: { fontFamily: fonts.displayBold, fontSize: 34, lineHeight: 38, color: colors.onSurface },
  subLabel: { fontSize: fontSizes.sm, color: colors.muted, textTransform: "uppercase", letterSpacing: 0.5, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  emittente: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "700", marginTop: 4 },
  barRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md },
  saldo: { color: colors.onSurfaceSecondary, fontSize: fontSizes.sm, fontWeight: "700" },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.divider },
  infoLabel: { color: colors.muted, fontSize: fontSizes.sm },
  infoValue: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600", flex: 1, textAlign: "right" },
  paymentAmount: { color: colors.success, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  emptyPayments: { alignItems: "center", paddingVertical: spacing.xl },
  editBlock: { gap: spacing.md },
  label: { fontSize: fontSizes.sm, color: colors.muted, fontWeight: "600" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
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
  },
  selectText: { fontSize: fontSizes.lg, flex: 1 },
  errorText: { color: colors.error, fontSize: fontSizes.sm, marginTop: 4 },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
  hintCard: { margin: spacing.lg, alignItems: "center", gap: spacing.md, padding: spacing.xl },
  hintText: { color: colors.onSurfaceSecondary, fontSize: fontSizes.base, textAlign: "center" },
  sheetOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  sheetPanel: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1, paddingTop: spacing.lg, paddingHorizontal: spacing.lg, gap: spacing.md, maxHeight: "90%" },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: fontSizes.xl, color: colors.onSurface, textTransform: "uppercase" },
  sheetActions: { flexDirection: "row", gap: spacing.md, paddingTop: spacing.sm },
}));
