import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { Linking, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, fmtDate, INVOICE_STATUS_LABELS, initials, JOB_STATUS_LABELS, WORK_TYPE_LABELS } from "@/src/lib/format";
import type { Customer, Invoice, Job } from "@/src/lib/types";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Header,
  IconButton,
  Input,
  LoadingView,
  Screen,
  SectionTitle,
} from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";
import { fiscalLine, KindBadge, KindPicker, type CustomerKind } from "@/src/components/customer-kind";

interface CustomerFormState {
  name: string;
  kind: CustomerKind;
  cf: string;
  sdi: string;
  pec: string;
  company: string;
  phone: string;
  email: string;
  piva: string;
  address: string;
  notes: string;
}

const emptyForm = (): CustomerFormState => ({ name: "", kind: "privato", cf: "", sdi: "", pec: "", company: "", phone: "", email: "", piva: "", address: "", notes: "" });

export default function ClienteRoute() {
  return (
    <Protected>
      <ClienteScreen />
    </Protected>
  );
}

function ClienteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = !id || id === "nuova";
  const router = useRouter();
  const isAdminUser = useAuth().user?.role === "admin";
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useStyles();

  const [form, setForm] = useState<CustomerFormState>(emptyForm());
  const [error, setError] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const customerQ = useQuery({ queryKey: ["customer", id], queryFn: () => api.get<Customer>(`/api/customers/${id}`), enabled: !isNew });
  const jobsQ = useQuery({ queryKey: ["jobs"], queryFn: () => api.get<Job[]>("/api/jobs"), enabled: !isNew });
  const invoicesQ = useQuery({ queryKey: ["invoices"], queryFn: () => api.get<Invoice[]>("/api/invoices"), enabled: !isNew });

  const customer = customerQ.data;

  useEffect(() => {
    if (customer) {
      setForm({ name: customer.name ?? "", kind: customer.kind === "piva" ? "piva" : "privato", cf: customer.cf ?? "", sdi: customer.sdi ?? "", pec: customer.pec ?? "", company: customer.company ?? "", phone: customer.phone ?? "", email: customer.email ?? "", piva: customer.piva ?? "", address: customer.address ?? "", notes: customer.notes ?? "" });
    }
  }, [customer]);

  const jobs = useMemo(() => (jobsQ.data ?? []).filter((j) => j.customer_id === id), [jobsQ.data, id]);
  const invoices = useMemo(() => (invoicesQ.data ?? []).filter((i) => i.customer_id === id), [invoicesQ.data, id]);

  const save = useMutation({
    // i campi del tipo non scelto vengono svuotati
    mutationFn: () => {
      const body = form.kind === "piva" ? { ...form, cf: "" } : { ...form, piva: "", sdi: "", pec: "" };
      return isNew ? api.post<Customer>("/api/customers", body) : api.patch<Customer>(`/api/customers/${id}`, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show(isNew ? "Cliente aggiunto" : "Cliente aggiornato");
      if (isNew) safeBack(router);
      else setEditMode(false);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore di salvataggio", "error"),
  });

  const del = useMutation({
    mutationFn: () => api.delete(`/api/customers/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show("Cliente eliminato");
      safeBack(router);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const submit = () => {
    if (!form.name.trim()) {
      setError("Il nome è obbligatorio");
      return;
    }
    setError(null);
    save.mutate();
  };

  const formView = (
    <>
      <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={90} keyboardShouldPersistTaps="handled">
        <KindPicker value={form.kind} onChange={(kind) => setForm((f) => ({ ...f, kind }))} testID="cliente-kind" />
        <Input label={form.kind === "piva" ? "Referente / nome *" : "Nome e cognome *"} testID="cliente-input-nome" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} placeholder="Es. Mario Rossi" error={error} />
        {form.kind === "piva" ? (
          <>
            <Input label="Ragione sociale" testID="cliente-input-azienda" value={form.company} onChangeText={(v) => setForm((f) => ({ ...f, company: v }))} placeholder="Es. Az. Agricola Rossi" />
            <Input label="Partita IVA" testID="cliente-input-piva" value={form.piva} onChangeText={(v) => setForm((f) => ({ ...f, piva: v }))} keyboardType="number-pad" placeholder="11 cifre" />
            <Input label="Codice Univoco SDI" testID="cliente-input-sdi" value={form.sdi} onChangeText={(v) => setForm((f) => ({ ...f, sdi: v.toUpperCase() }))} autoCapitalize="characters" placeholder="7 caratteri" />
            <Input label="PEC" testID="cliente-input-pec" value={form.pec} onChangeText={(v) => setForm((f) => ({ ...f, pec: v }))} keyboardType="email-address" autoCapitalize="none" placeholder="nome@pec.it" />
          </>
        ) : (
          <Input label="Codice Fiscale" testID="cliente-input-cf" value={form.cf} onChangeText={(v) => setForm((f) => ({ ...f, cf: v.toUpperCase() }))} autoCapitalize="characters" placeholder="Facoltativo" />
        )}
        <Input label="Telefono" testID="cliente-input-telefono" value={form.phone} onChangeText={(v) => setForm((f) => ({ ...f, phone: v }))} keyboardType="phone-pad" placeholder="+39 333 0000000" />
        <Input label="Email" testID="cliente-input-email" value={form.email} onChangeText={(v) => setForm((f) => ({ ...f, email: v }))} keyboardType="email-address" autoCapitalize="none" placeholder="nome@email.it" />
        <Input label="Indirizzo" testID="cliente-input-indirizzo" value={form.address} onChangeText={(v) => setForm((f) => ({ ...f, address: v }))} placeholder="Via, CAP, città" />
        <Input label="Note" testID="cliente-input-note" value={form.notes} onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))} multiline placeholder="Note sul cliente…" />
        <View style={{ height: 120 + insets.bottom }} />
      </KeyboardAwareScrollView>
      <KeyboardStickyView style={styles.sticky} offset={{ closed: 0, opened: -12 }}>
        <Button label={isNew ? "Aggiungi cliente" : "Salva modifiche"} onPress={submit} loading={save.isPending} full testID="cliente-save-button" />
      </KeyboardStickyView>
    </>
  );

  if (isNew || editMode) {
    return (
      <Screen testID="cliente-form-screen">
        <Header title={isNew ? "Nuovo cliente" : "Modifica cliente"} onBack={() => (isNew ? safeBack(router) : setEditMode(false))} />
        {formView}
      </Screen>
    );
  }

  if (customerQ.isLoading) {
    return (
      <Screen testID="cliente-detail-screen">
        <LoadingView />
      </Screen>
    );
  }
  if (customerQ.isError || !customer) {
    return (
      <Screen testID="cliente-detail-screen">
        <Header title="Cliente" onBack={() => safeBack(router)} />
        <Card style={styles.hintCard}>
          <Text style={styles.hintText}>Impossibile caricare il cliente.</Text>
          <Button label="Riprova" variant="secondary" onPress={() => customerQ.refetch()} testID="cliente-retry-button" />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen testID="cliente-detail-screen">
      <Header
        title={customer.name}
        subtitle={customer.company || undefined}
        onBack={() => safeBack(router)}
        right={!isAdminUser ? undefined : <IconButton icon="trash-can-outline" onPress={() => setConfirmDelete(true)} tone="danger" testID="cliente-delete-button" />}
      />

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.sm }}>
      <SectionTitle>Contatti</SectionTitle>
      <Card testID="cliente-contact-card">
        <View style={styles.contactRow}>
          <View style={[styles.avatar, { backgroundColor: colors.surfaceTertiary }]}>
            <Text style={[styles.avatarText, { color: colors.brandPrimary }]}>{initials(customer.company || customer.name)}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <Text style={styles.name}>{customer.name}</Text>
              <KindBadge kind={customer.kind} testID="cliente-kind-badge" />
            </View>
            {customer.company ? <Text style={styles.sub}>{customer.company}</Text> : null}
            {(customer.spent ?? 0) > 0 ? <Badge label={`Fatturato ${eur(customer.spent ?? 0)}`} tone="brand" testID="cliente-spent-badge" /> : null}
          </View>
        </View>
        <View style={styles.contactActions}>
          {customer.phone ? (
            <>
              <Button label="Chiama" icon="phone" size="sm" variant="secondary" onPress={() => Linking.openURL(`tel:${customer.phone.replace(/\s/g, "")}`)} testID="cliente-call-button" style={{ flex: 1 }} />
              <Button label="WhatsApp" icon="whatsapp" size="sm" variant="secondary" onPress={() => Linking.openURL(`https://wa.me/${customer.phone.replace(/[^0-9]/g, "")}`)} testID="cliente-whatsapp-button" style={{ flex: 1 }} />
            </>
          ) : null}
          {customer.email ? (
            <Button label="Email" icon="email-outline" size="sm" variant="secondary" onPress={() => Linking.openURL(`mailto:${customer.email}`)} testID="cliente-email-button" style={{ flex: 1 }} />
          ) : null}
        </View>
        {fiscalLine(customer) ? <InfoRow label={customer.kind === "piva" ? "Dati fiscali" : "Codice Fiscale"} value={fiscalLine(customer)} /> : customer.piva ? <InfoRow label="P.IVA / C.F." value={customer.piva} /> : null}
        {customer.address ? <InfoRow label="Indirizzo" value={customer.address} /> : null}
        {customer.notes ? <InfoRow label="Note" value={customer.notes} /> : null}
      </Card>

      <SectionTitle>Storico lavori ({jobs.length})</SectionTitle>
      {jobs.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Text style={styles.sub}>Nessun lavoro per questo cliente</Text>
        </Card>
      ) : (
        <View style={{ gap: spacing.sm }}>
          {jobs.slice(0, 8).map((j) => (
            <Card key={j.id} onPress={() => router.push(`/lavoro/${j.id}`)} testID={`cliente-job-${j.id}`}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle}>{WORK_TYPE_LABELS[j.work_type] ?? j.work_type}{j.vehicle ? ` · ${j.vehicle}` : ""}</Text>
                  <Text style={styles.sub}>{j.scheduled_date ? fmtDate(j.scheduled_date) : "Senza data"}</Text>
                </View>
                <Badge label={JOB_STATUS_LABELS[j.status] ?? String(j.status)} tone="neutral" />
              </View>
            </Card>
          ))}
        </View>
      )}

      <SectionTitle>Fatture ({invoices.length})</SectionTitle>
      {invoices.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Text style={styles.sub}>Nessuna fattura per questo cliente</Text>
        </Card>
      ) : (
        <View style={{ gap: spacing.sm }}>
          {invoices.slice(0, 8).map((i) => (
            <Card key={i.id} onPress={() => router.push(`/fattura/${i.id}`)} testID={`cliente-invoice-${i.id}`}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle}>{i.number}</Text>
                  <Text style={styles.sub}>{fmtDate(i.issue_date)}</Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={styles.price}>{eur(i.amount)}</Text>
                  <Badge label={INVOICE_STATUS_LABELS[i.status] ?? String(i.status)} tone={i.status === "pagata" ? "success" : i.status === "scaduta" ? "error" : "warning"} />
                </View>
              </View>
            </Card>
          ))}
        </View>
      )}

      <Button label="Modifica dati cliente" variant="secondary" icon="pencil" onPress={() => setEditMode(true)} testID="cliente-edit-toggle-button" />
      </ScrollView>

      <ConfirmDialog
        visible={confirmDelete}
        title="Eliminare il cliente?"
        message={`${customer.name} verrà rimosso dalla rubrica. Lavori e fatture restano nell'archivio.`}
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

const useStyles = makeStyles((colors) => ({
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.md },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
  contactRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatar: { width: 52, height: 52, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.displayBold, fontSize: fontSizes.xl },
  name: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  contactActions: { flexDirection: "row", gap: spacing.sm, marginVertical: spacing.md },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.divider },
  infoLabel: { color: colors.muted, fontSize: fontSizes.sm },
  infoValue: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600", flex: 1, textAlign: "right" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  rowTitle: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  price: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.base },
  emptyCard: { alignItems: "center", paddingVertical: spacing.xl },
  hintCard: { margin: spacing.lg, alignItems: "center", gap: spacing.md, padding: spacing.xl },
  hintText: { color: colors.onSurfaceSecondary, fontSize: fontSizes.base, textAlign: "center" },
}));
