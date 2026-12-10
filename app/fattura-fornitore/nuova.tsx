// Nuova fattura passiva: foto o PDF del fornitore -> l'IA compila i campi -> controllo e salvo.

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Image, Text, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { authHeaders, readError } from "@/src/lib/files";
import { todayStr } from "@/src/lib/format";
import type { SupplierInvoice } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { uploadForm } from "@/src/utils/upload";
import { Button, Card, Header, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { PhotoSource, type PickedFile } from "@/src/components/photo-source";
import { checkSinvForm, emptySinvForm, SupplierInvoiceFields, type SinvForm } from "@/src/components/supplier-invoice-form";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

interface Extract {
  supplier: string;
  number: string;
  issue_date: string | null;
  due_date: string | null;
  taxable: number | null;
  vat: number | null;
  total: number | null;
  paid: boolean;
  duplicate: boolean;
}

const API = process.env.EXPO_PUBLIC_BACKEND_URL ?? "";
const fmt = (n: number | null) => (n == null ? "" : n.toFixed(2).replace(".", ","));

export default function NuovaFatturaFornitoreRoute() {
  return (
    <Protected>
      <NuovaFatturaFornitore />
    </Protected>
  );
}

function NuovaFatturaFornitore() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [form, setForm] = useState<SinvForm>(emptySinvForm(todayStr()));
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const read = async (f: PickedFile) => {
    setFile(f);
    setError(null);
    setNote(null);
    setReading(true);
    try {
      const res = await uploadForm(`${API}/api/supplier-invoices/extract`, { headers: await authHeaders(), files: { file: f } });
      if (!res.ok) throw new Error(await readError(res, "Lettura non riuscita: compila i dati a mano"));
      const d = (await res.json()) as Extract;
      setForm((cur) => ({
        ...cur,
        supplier: d.supplier || cur.supplier,
        number: d.number || cur.number,
        issue: d.issue_date || cur.issue,
        due: d.due_date || d.issue_date || cur.due,
        taxable: d.taxable == null ? cur.taxable : fmt(d.taxable),
        vat: d.vat == null ? cur.vat : fmt(d.vat),
        total: d.total == null ? cur.total : fmt(d.total),
        paid: d.paid,
      }));
      setNote(d.duplicate ? `Attenzione: la fattura ${d.number} di ${d.supplier} è già registrata.` : "Dati letti dall'IA: controllali prima di salvare.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Lettura non riuscita: compila i dati a mano");
    } finally {
      setReading(false);
    }
  };

  const save = async () => {
    const chk = checkSinvForm(form);
    if ("error" in chk) return setError(chk.error);
    setError(null);
    setBusy(true);
    try {
      const res = await uploadForm(`${API}/api/supplier-invoices`, { headers: await authHeaders(), fields: chk.values, files: file ? { file } : {} });
      if (!res.ok) throw new Error(await readError(res, "Salvataggio non riuscito"));
      const inv = (await res.json()) as SupplierInvoice;
      qc.invalidateQueries({ queryKey: ["supplier-invoices"] });
      qc.invalidateQueries({ queryKey: ["ledger"] });
      toast.show(`Fattura ${inv.supplier} registrata`);
      router.replace(`/fattura-fornitore/${inv.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Salvataggio non riuscito");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="sinv-new-screen">
      <Header title="Fattura fornitore" subtitle="Ricevuta da un fornitore" onBack={() => safeBack(router)} />
      <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={90} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: spacing.md }}>
          {file ? (
            <View style={styles.fileRow} testID="sinv-file">
              {file.mimeType.startsWith("image/") ? (
                <Image source={{ uri: file.uri }} style={styles.thumb} />
              ) : (
                <MaterialCommunityIcons name="file-pdf-box" size={40} color={colors.brandPrimary} />
              )}
              <Text style={styles.fileName} numberOfLines={1}>
                {file.name}
              </Text>
            </View>
          ) : (
            <Text style={styles.sub}>Fotografa la fattura o scegli il PDF: l&apos;app legge fornitore, numero, date e importi.</Text>
          )}
          <PhotoSource onPick={read} reason="Fotografa le fatture dei fornitori per registrarle" pdf prefix="sinv" />
        </Card>
        {reading ? (
          <View style={styles.aiRow} testID="sinv-reading">
            <ActivityIndicator color={colors.brandPrimary} />
            <Text style={styles.sub}>L&apos;IA sta leggendo la fattura…</Text>
          </View>
        ) : note ? (
          <View style={styles.aiRow} testID="sinv-ai-note">
            <MaterialCommunityIcons name="creation" size={18} color={colors.brandPrimary} />
            <Text style={[styles.sub, { flex: 1 }]}>{note}</Text>
          </View>
        ) : null}
        <SupplierInvoiceFields form={form} onChange={setForm} />
        {error ? (
          <Text style={[styles.sub, { color: colors.error }]} testID="sinv-error">
            {error}
          </Text>
        ) : null}
        <View style={{ height: 120 + insets.bottom }} />
      </KeyboardAwareScrollView>
      <KeyboardStickyView style={[styles.sticky, { paddingBottom: insets.bottom + 8 }]} offset={{ closed: 0, opened: -12 }}>
        <Button label="Registra fattura" icon="check" onPress={save} loading={busy} disabled={reading} full testID="sinv-save-button" />
      </KeyboardStickyView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.md },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  aiRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  fileRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  thumb: { width: 56, height: 56, borderRadius: radius.md },
  fileName: { flex: 1, color: c.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: c.surface },
}));
