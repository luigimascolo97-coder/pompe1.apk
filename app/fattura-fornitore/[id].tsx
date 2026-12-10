// Dettaglio fattura fornitore: importi con IVA, file allegato, segna pagata, modifica, elimina.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { openAuthedFile } from "@/src/lib/files";
import { eur, fmtDate, todayStr } from "@/src/lib/format";
import type { SupplierInvoice } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { Badge, Button, Card, ConfirmDialog, ErrorBanner, Header, IconButton, LoadingView, Screen } from "@/src/components/ui";
import { checkSinvForm, SupplierInvoiceFields, type SinvForm } from "@/src/components/supplier-invoice-form";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes } from "@/src/theme";

export const SINV_STATUS: Record<string, { label: string; tone: "success" | "error" | "warning" }> = {
  pagata: { label: "Pagata", tone: "success" },
  scaduta: { label: "Scaduta", tone: "error" },
  da_pagare: { label: "Da pagare", tone: "warning" },
};

const fmt = (n: number) => n.toFixed(2).replace(".", ",");
const toForm = (s: SupplierInvoice): SinvForm => ({
  supplier: s.supplier, number: s.number, issue: s.issue_date, due: s.due_date, taxable: fmt(s.taxable), vat: fmt(s.vat), total: fmt(s.total), paid: s.paid, notes: s.notes,
});

export default function FatturaFornitoreRoute() {
  return (
    <Protected>
      <FatturaFornitore />
    </Protected>
  );
}

function FatturaFornitore() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [edit, setEdit] = useState<SinvForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const q = useQuery({ queryKey: ["supplier-invoices", id], queryFn: () => api.get<SupplierInvoice>(`/api/supplier-invoices/${id}`) });
  const done = () => {
    qc.invalidateQueries({ queryKey: ["supplier-invoices"] });
    qc.invalidateQueries({ queryKey: ["ledger"] });
  };
  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<SupplierInvoice>(`/api/supplier-invoices/${id}`, body),
    onSuccess: (s) => {
      qc.setQueryData(["supplier-invoices", id], s);
      done();
      setEdit(null);
      toast.show("Fattura aggiornata");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Salvataggio non riuscito"),
  });
  const del = useMutation({
    mutationFn: () => api.delete(`/api/supplier-invoices/${id}`),
    onSuccess: () => {
      done();
      toast.show("Fattura eliminata");
      safeBack(router);
    },
  });

  const saveEdit = () => {
    if (!edit) return;
    const chk = checkSinvForm(edit);
    if ("error" in chk) return setError(chk.error);
    const v = chk.values;
    setError(null);
    patch.mutate({
      supplier: v.supplier, number: v.number, issue_date: v.issue_date || null, due_date: v.due_date || null, total: Number(v.total),
      ...(v.taxable ? { taxable: Number(v.taxable) } : {}), ...(v.vat ? { vat: Number(v.vat) } : {}), paid: v.paid === "true", notes: v.notes,
    });
  };

  const s = q.data;
  return (
    <Screen testID="sinv-detail-screen">
      <Header
        title={s?.supplier || "Fattura fornitore"}
        subtitle={s?.number ? `N. ${s.number}` : "Fattura passiva"}
        onBack={() => safeBack(router)}
        right={s && !edit ? <IconButton icon="pencil" onPress={() => setEdit(toForm(s))} testID="sinv-edit-button" tone="brand" /> : undefined}
      />
      {q.isLoading ? (
        <LoadingView />
      ) : !s ? (
        <ErrorBanner message="Impossibile caricare la fattura" onRetry={() => q.refetch()} />
      ) : edit ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SupplierInvoiceFields form={edit} onChange={setEdit} />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.row}>
            <Button label="Annulla" variant="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} testID="sinv-cancel-edit" />
            <Button label="Salva" icon="check" onPress={saveEdit} loading={patch.isPending} style={{ flex: 1 }} testID="sinv-save-edit" />
          </View>
          <View style={{ height: insets.bottom + 32 }} />
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Card style={{ gap: spacing.sm }}>
            <View style={styles.rowBetween}>
              <Badge label={SINV_STATUS[s.status].label} tone={SINV_STATUS[s.status].tone} testID="sinv-status" />
              <Text style={styles.total} testID="sinv-total">
                {eur(s.total)}
              </Text>
            </View>
            <Line label="Imponibile" value={eur(s.taxable)} />
            <Line label="IVA" value={eur(s.vat)} />
            <Line label="Data fattura" value={fmtDate(s.issue_date)} />
            <Line label={s.paid ? "Pagata il" : "Da pagare entro"} value={fmtDate(s.paid ? s.paid_date : s.due_date)} />
            {s.notes ? <Text style={styles.sub}>{s.notes}</Text> : null}
          </Card>
          {s.paid ? (
            <Button label="Segna come da pagare" icon="undo" variant="ghost" onPress={() => patch.mutate({ paid: false })} loading={patch.isPending} testID="sinv-unpay-button" />
          ) : (
            <Button label={`Segna pagata oggi (${fmtDate(todayStr())})`} icon="cash-check" onPress={() => patch.mutate({ paid: true })} loading={patch.isPending} testID="sinv-pay-button" />
          )}
          {s.has_attachment ? (
            <Button label="Apri fattura originale" icon="file-eye-outline" variant="secondary" onPress={() => openAuthedFile(`/api/supplier-invoices/${s.id}/file`)} testID="sinv-open-file" />
          ) : null}
          {user.role === "admin" ? <Button label="Elimina fattura" icon="delete-outline" variant="danger" onPress={() => setConfirm(true)} testID="sinv-delete-button" /> : null}
          <View style={{ height: insets.bottom + 32 }} />
        </ScrollView>
      )}
      <ConfirmDialog
        visible={confirm}
        title="Eliminare la fattura?"
        message={`La fattura di ${s?.supplier ?? ""} sparisce dal fatturato passivo.`}
        onConfirm={() => del.mutate()}
        onCancel={() => setConfirm(false)}
        loading={del.isPending}
      />
    </Screen>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.rowBetween}>
      <Text style={styles.sub}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: "row", gap: spacing.md },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  total: { fontFamily: fonts.displayBold, fontSize: 28, color: c.onSurface },
  value: { fontSize: fontSizes.base, fontWeight: "600", color: c.onSurface },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  error: { color: c.error, fontSize: fontSizes.sm },
}));
