import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Modal, RefreshControl, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import type { Supplier } from "@/src/lib/types";
import { authHeaders, openAuthedFile, readError } from "@/src/lib/files";
import { uploadForm } from "@/src/utils/upload";
import { eur, fmtDate, giorniLabel, parseImporto, todayStr } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import { Badge, Button, Card, Chip, ChipRow, ConfirmDialog, EmptyState, ErrorBanner, FAB, Header, IconButton, Input, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface Expense {
  id: string;
  category: string;
  title: string;
  amount: number;
  due_date: string;
  recurrence: string;
  notes: string;
  paid: boolean;
  paid_date: string | null;
  has_attachment: boolean;
  attachment_name?: string;
  supplier?: string;
}

async function uploadAttachment(id: string, a: DocumentPicker.DocumentPickerAsset): Promise<Expense> {
  const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/expenses/${id}/attachment`, {
    headers: await authHeaders(),
    files: { file: { uri: a.uri, name: a.name || "documento.pdf", mimeType: a.mimeType || "application/pdf" } },
  });
  if (!res.ok) throw new Error(await readError(res, "Allegato non caricato"));
  return res.json();
}

// voci tipiche dell'officina: un tocco precompila categoria e ricorrenza
const PRESETS: { category: string; recurrence: string }[] = [
  { category: "TARI", recurrence: "semiannual" },
  { category: "IRPEF", recurrence: "semiannual" },
  { category: "IMU", recurrence: "semiannual" },
  { category: "IVA", recurrence: "quarterly" },
  { category: "Corrente", recurrence: "bimonthly" },
  { category: "Internet", recurrence: "monthly" },
  { category: "Contributi soci", recurrence: "quarterly" },
  { category: "Contributi dipendenti", recurrence: "monthly" },
  { category: "PEC Legalmail", recurrence: "yearly" },
  { category: "Aruba fatture elettroniche", recurrence: "yearly" },
  { category: "Fornitori", recurrence: "none" },
  { category: "Commercialista", recurrence: "monthly" },
  { category: "Smaltimento rifiuti", recurrence: "none" },
  { category: "Altro", recurrence: "none" },
];
const RECURRENCES: [string, string][] = [
  ["none", "Una volta"],
  ["monthly", "Mensile"],
  ["bimonthly", "Bimestrale"],
  ["quarterly", "Trimestrale"],
  ["semiannual", "Semestrale"],
  ["yearly", "Annuale"],
];
const recLabel = (r: string) => RECURRENCES.find((x) => x[0] === r)?.[1] ?? r;
const daysTo = (d: string) => Math.round((new Date(`${d}T00:00:00`).getTime() - new Date(`${todayStr()}T00:00:00`).getTime()) / 86400000);
const EMPTY = { category: "", supplier: "", title: "", amount: "", due_date: todayStr(), recurrence: "none", notes: "" };

export default function SpeseRoute() {
  return (
    <Protected>
      <Spese />
    </Protected>
  );
}

function Spese() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("da_pagare");
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Expense | null>(null);
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [attaching, setAttaching] = useState(false);

  const suppliersQ = useQuery({ queryKey: ["suppliers"], queryFn: () => api.get<Supplier[]>("/api/suppliers") });
  const q = useQuery({ queryKey: ["expenses", status], queryFn: () => api.get<{ items: Expense[]; total: number; paid_total: number }>(`/api/expenses?status=${status}`) });
  const items = q.data?.items ?? [];
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["expenses"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["calendar-events"] });
    queryClient.invalidateQueries({ queryKey: ["expenses-summary"] });
    queryClient.invalidateQueries({ queryKey: ["tax-plan"] });
  };

  const open = (e: Expense | "new", preset?: (typeof PRESETS)[number]) => {
    setEditing(e);
    setError(null);
    setFile(null);
    setForm(
      e === "new"
        ? { ...EMPTY, due_date: todayStr(), category: preset?.category ?? "", recurrence: preset?.recurrence ?? "none" }
        : { category: e.category, supplier: e.supplier ?? "", title: e.title, amount: e.amount ? e.amount.toFixed(2).replace(".", ",") : "", due_date: e.due_date, recurrence: e.recurrence, notes: e.notes },
    );
  };
  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, category: form.category.trim(), amount: form.amount.trim() ? parseImporto(form.amount) : 0 };
      return editing === "new" ? api.post<Expense>("/api/expenses", body) : api.patch<Expense>(`/api/expenses/${(editing as Expense).id}`, body);
    },
    onSuccess: async (saved) => {
      let msg = editing === "new" ? "Scadenza aggiunta" : "Scadenza aggiornata";
      if (file) {
        try {
          await uploadAttachment(saved.id, file);
          msg += " con allegato";
        } catch (e) {
          toast.show(e instanceof Error ? `Salvata, ma ${e.message.toLowerCase()}` : "Allegato non caricato", "error");
          msg = "";
        }
      }
      refresh();
      if (msg) toast.show(msg);
      setEditing(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const pay = useMutation({
    mutationFn: (e: Expense) => api.post<{ next: Expense | null }>(`/api/expenses/${e.id}/pay`, {}),
    onSuccess: (r) => {
      refresh();
      toast.show(r.next ? `Pagata · prossima scadenza ${fmtDate(r.next.due_date)}` : "Segnata come pagata");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });
  const remove = useMutation({
    mutationFn: (e: Expense) => api.delete(`/api/expenses/${e.id}`),
    onSuccess: () => {
      refresh();
      setToDelete(null);
      toast.show("Scadenza eliminata");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const current = editing && editing !== "new" ? (items.find((x) => x.id === editing.id) ?? editing) : null;
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"], copyToCacheDirectory: true, multiple: false });
    if (r.canceled) return;
    const a = r.assets[0];
    if (!current) return setFile(a); // nuova scadenza: si carica al salvataggio
    setAttaching(true);
    try {
      await uploadAttachment(current.id, a);
      refresh();
      toast.show("Documento allegato");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Allegato non caricato");
    } finally {
      setAttaching(false);
    }
  };
  const detach = useMutation({
    mutationFn: (id: string) => api.delete(`/api/expenses/${id}/attachment`),
    onSuccess: () => {
      refresh();
      toast.show("Allegato rimosso");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const openDoc = (id: string) => openAuthedFile(`/api/expenses/${id}/attachment`).catch((e) => toast.show(e instanceof Error ? e.message : "File non disponibile", "error"));

  const submit = () => {
    if (!form.category.trim()) return setError("Scegli o scrivi la categoria");
    if (form.amount.trim() && (isNaN(parseImporto(form.amount)) || parseImporto(form.amount) < 0)) return setError("Importo non valido");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.due_date)) return setError("Data nel formato AAAA-MM-GG");
    setError(null);
    save.mutate();
  };
  const set = (k: keyof typeof EMPTY) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setError(null);
  };

  return (
    <Screen testID="spese-screen">
      <Header title="Spese e scadenze" subtitle={q.data ? `${status === "pagate" ? "Pagato" : "Totale"}: ${eur(status === "pagate" ? q.data.paid_total : q.data.total)}` : "Tasse, utenze, contributi, rinnovi"} onBack={() => safeBack(router)} right={<IconButton icon="chart-bar" onPress={() => router.push("/piano-spese")} testID="spese-piano-button" tone="brand" />} />
      <ChipRow testID="spese-filter">
        {[
          ["da_pagare", "Da pagare"],
          ["pagate", "Pagate"],
          ["", "Tutte"],
        ].map(([v, l]) => (
          <Chip key={v || "tutte"} label={l} selected={status === v} onPress={() => setStatus(v)} testID={`spese-filter-${v || "tutte"}`} />
        ))}
      </ChipRow>
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile caricare le spese" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 120 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          ListHeaderComponent={
            <View style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
              <View style={{ flexDirection: "row", gap: spacing.sm }}>
                <Button label="Riepilogo e PDF" icon="chart-box-outline" variant="secondary" size="sm" onPress={() => router.push("/spese-riepilogo")} testID="spese-riepilogo-button" style={{ flex: 1 }} />
                <Button label="Accantonamento" icon="piggy-bank-outline" variant="secondary" size="sm" onPress={() => router.push("/accantonamento")} testID="spese-accantonamento-button" style={{ flex: 1 }} />
              </View>
              <Text style={styles.label}>Aggiungi al volo</Text>
              <View style={styles.presets}>
                {PRESETS.map((p) => (
                  <Chip key={p.category} label={p.category} selected={false} onPress={() => open("new", p)} testID={`spese-preset-${p.category.replace(/[^a-z0-9]+/gi, "-")}`} />
                ))}
              </View>
            </View>
          }
          renderItem={({ item }) => {
            const g = daysTo(item.due_date);
            return (
              <View style={styles.rowWrap}>
                <Card onPress={() => open(item)} style={{ flex: 1 }} testID={`spesa-${item.id}`}>
                  <View style={styles.head}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>
                        {item.supplier ? `${item.supplier} · ` : ""}
                        {item.category}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {[item.title, fmtDate(item.due_date), recLabel(item.recurrence)].filter(Boolean).join(" · ")}
                      </Text>
                    </View>
                    {item.has_attachment ? <MaterialCommunityIcons name="paperclip" size={18} color={colors.brandPrimary} testID={`spesa-clip-${item.id}`} /> : null}
                    <Text style={styles.amount}>{item.amount ? eur(item.amount) : "—"}</Text>
                  </View>
                  {item.paid ? (
                    <Badge label={`Pagata ${item.paid_date ? fmtDate(item.paid_date) : ""}`} tone="success" />
                  ) : (
                    <Badge label={giorniLabel(g)} tone={g < 0 ? "error" : g <= 10 ? "warning" : "info"} />
                  )}
                </Card>
                {!item.paid ? <IconButton icon="check-circle-outline" tone="brand" onPress={() => !pay.isPending && pay.mutate(item)} testID={`spesa-pay-${item.id}`} /> : null}
              </View>
            );
          }}
          ListEmptyComponent={<EmptyState icon="calendar-check" title="Niente da pagare" message="Aggiungi tasse, bollette, contributi e rinnovi per ricevere l'avviso in Home" testID="spese-empty" />}
        />
      )}
      <FAB label="Nuova scadenza" icon="plus" onPress={() => open("new")} bottom={insets.bottom + 16} testID="spesa-add-fab" />

      <Modal visible={!!editing} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <View style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, paddingBottom: insets.bottom + spacing.lg }]} testID="spesa-sheet">
            <KeyboardAwareScrollView contentContainerStyle={{ gap: spacing.md }} bottomOffset={24} keyboardShouldPersistTaps="handled">
              <Text style={styles.title}>{editing === "new" ? "Nuova scadenza" : "Modifica scadenza"}</Text>
              <Input label="Categoria *" testID="spesa-input-categoria" value={form.category} onChangeText={set("category")} placeholder="Es. TARI" />
              <Input label="Fornitore / ente" testID="spesa-input-fornitore" value={form.supplier} onChangeText={set("supplier")} placeholder="Es. Bosch Ricambi, Enel, Comune…" />
              {(suppliersQ.data ?? []).length ? (
                <View style={styles.presets}>
                  {(suppliersQ.data ?? [])
                    .filter((sp) => (form.supplier.trim() ? sp.name.toLowerCase().includes(form.supplier.trim().toLowerCase()) : sp.saved))
                    .slice(0, form.supplier.trim() ? 8 : 20)
                    .map((sp) => (
                      <Chip
                        key={sp.key}
                        label={sp.primary ? `★ ${sp.name}` : sp.name}
                        selected={form.supplier === sp.name}
                        onPress={() => setForm((f) => ({ ...f, supplier: sp.name, category: f.category || sp.expense_category || f.category }))}
                        testID={`spesa-fornitore-${sp.key.replace(/[^a-z0-9]+/gi, "-")}`}
                      />
                    ))}
                </View>
              ) : null}
              <Input label="Descrizione" testID="spesa-input-titolo" value={form.title} onChangeText={set("title")} placeholder="Es. 2ª rata, F24…" />
              <View style={{ flexDirection: "row", gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Input label="Importo €" testID="spesa-input-importo" value={form.amount} onChangeText={set("amount")} keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Scadenza (AAAA-MM-GG)" testID="spesa-input-data" value={form.due_date} onChangeText={set("due_date")} />
                </View>
              </View>
              <Text style={styles.label}>Si ripete</Text>
              <View style={styles.presets}>
                {RECURRENCES.map(([v, l]) => (
                  <Chip key={v} label={l} selected={form.recurrence === v} onPress={() => set("recurrence")(v)} testID={`spesa-ricorrenza-${v}`} />
                ))}
              </View>
              <Input label="Note" testID="spesa-input-note" value={form.notes} onChangeText={set("notes")} multiline />
              <View style={styles.attach} testID="spesa-allegato">
                <MaterialCommunityIcons name="paperclip" size={20} color={colors.muted} />
                <Text style={[styles.sub, { flex: 1 }]} numberOfLines={1}>
                  {current?.has_attachment ? current.attachment_name || "Documento allegato" : file ? file.name : "F24, bolletta o ricevuta (PDF o foto)"}
                </Text>
                {current?.has_attachment ? (
                  <>
                    <IconButton icon="eye-outline" tone="brand" onPress={() => openDoc(current.id)} testID="spesa-allegato-apri" />
                    <IconButton icon="close" tone="danger" onPress={() => detach.mutate(current.id)} testID="spesa-allegato-rimuovi" />
                  </>
                ) : null}
                <Button label={current?.has_attachment ? "Sostituisci" : "Allega"} icon="upload" variant="secondary" size="sm" onPress={pick} loading={attaching} testID="spesa-allegato-button" />
              </View>
              {error ? (
                <Text style={styles.error} testID="spesa-error">
                  {error}
                </Text>
              ) : null}
              <View style={{ flexDirection: "row", gap: spacing.md }}>
                <Button label="Annulla" variant="secondary" size="sm" onPress={() => setEditing(null)} testID="spesa-cancel-button" style={{ flex: 1 }} />
                <Button label="Salva" icon="content-save" size="sm" onPress={submit} loading={save.isPending} testID="spesa-save-button" style={{ flex: 1 }} />
              </View>
              {editing && editing !== "new" ? (
                <Button
                  label="Elimina"
                  icon="trash-can-outline"
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    setToDelete(editing);
                    setEditing(null);
                  }}
                  testID="spesa-delete-button"
                />
              ) : null}
            </KeyboardAwareScrollView>
          </View>
        </View>
      </Modal>
      <ConfirmDialog
        visible={!!toDelete}
        title="Eliminare la scadenza?"
        message={toDelete ? `${toDelete.category} del ${fmtDate(toDelete.due_date)}` : ""}
        confirmLabel="Elimina"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
        loading={remove.isPending}
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  rowWrap: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.xs },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  amount: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  panel: { maxHeight: "92%", borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1, padding: spacing.lg },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  error: { color: colors.error, fontSize: fontSizes.sm },
  attach: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm },
}));
