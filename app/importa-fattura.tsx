import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { authHeaders, readError } from "@/src/lib/files";
import { isValidDateStr, parseImporto, todayStr } from "@/src/lib/format";
import type { Customer, Invoice } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { uploadForm } from "@/src/utils/upload";
import { Button, Card, DateField, Header, Input, MaterialCommunityIcons, Screen, SelectSheet, SwitchRow } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

interface ExtractResult {
  number: string;
  customer_id: string | null;
  customer_name: string;
  issue_date: string | null;
  due_date: string | null;
  amount: number | null;
  paid: boolean;
  duplicate: boolean;
}

export default function ImportaFatturaRoute() {
  return (
    <Protected>
      <ImportaFattura />
    </Protected>
  );
}

function ImportaFattura() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [number, setNumber] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [issue, setIssue] = useState<string | null>(todayStr());
  const [due, setDue] = useState<string | null>(todayStr());
  const [amount, setAmount] = useState("");
  const [paid, setPaid] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const customersQ = useQuery({ queryKey: ["customers"], queryFn: () => api.get<Customer[]>("/api/customers") });
  const selected = (customersQ.data ?? []).find((c) => c.id === customerId);

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    setFile(a);
    setError(null);
    await readWithAi(a);
  };

  // l'IA legge il PDF e compila numero, cliente, importo e date: l'utente controlla e salva
  const readWithAi = async (a: DocumentPicker.DocumentPickerAsset) => {
    setReading(true);
    setAiNote(null);
    try {
      const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/invoices/extract`, {
        headers: await authHeaders(),
        files: { file: { uri: a.uri, name: a.name || "fattura.pdf", mimeType: "application/pdf" } },
      });
      if (!res.ok) throw new Error(await readError(res, "Lettura non riuscita"));
      const d = (await res.json()) as ExtractResult;
      if (d.number) setNumber(d.number);
      if (d.customer_id) {
        setCustomerId(d.customer_id);
        setCustomerName("");
      } else if (d.customer_name) {
        setCustomerId(null);
        setCustomerName(d.customer_name);
      }
      if (d.amount) setAmount(d.amount.toFixed(2).replace(".", ","));
      if (d.issue_date) setIssue(d.issue_date);
      if (d.due_date || d.issue_date) setDue(d.due_date || d.issue_date);
      setPaid(!!d.paid);
      setAiNote(
        d.duplicate
          ? `Attenzione: la fattura ${d.number} è già registrata nell'app.`
          : `Dati letti dall'IA${d.customer_id ? " · cliente trovato in rubrica" : ""}: controllali prima di salvare.`,
      );
    } catch (e) {
      if (!number) setNumber((a.name || "").replace(/\.pdf$/i, "").slice(0, 40));
      setAiNote(e instanceof Error ? e.message : "Lettura non riuscita: compila i dati a mano");
    } finally {
      setReading(false);
    }
  };

  const submit = async () => {
    const amt = parseImporto(amount);
    if (!file) return setError("Scegli il PDF della fattura");
    if (!amount.trim() || isNaN(amt) || amt <= 0) return setError("Inserisci un importo valido");
    if (!isValidDateStr(issue) || !isValidDateStr(due)) return setError("Date non valide");
    if (!customerId && !customerName.trim()) return setError("Seleziona o scrivi il cliente");
    setError(null);
    setBusy(true);
    try {
      const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/invoices/import`, {
        headers: await authHeaders(),
        files: { file: { uri: file.uri, name: file.name || "fattura.pdf", mimeType: "application/pdf" } },
        fields: {
          number: number.trim(),
          customer_id: customerId ?? "",
          customer_name: customerName.trim(),
          issue_date: issue ?? "",
          due_date: due ?? "",
          amount: String(amt),
          paid: paid ? "true" : "false",
        },
      });
      if (!res.ok) throw new Error(await readError(res, "Caricamento non riuscito"));
      const inv = (await res.json()) as Invoice;
      queryClient.invalidateQueries();
      toast.show(`Fattura ${inv.number} importata`);
      router.replace(`/fattura/${inv.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Caricamento non riuscito");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="importa-fattura-screen">
      <Header title="Importa fattura" subtitle="PDF emesso da altri gestionali" onBack={() => safeBack(router)} />
      <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={90} keyboardShouldPersistTaps="handled">
        <Pressable onPress={pick} testID="importa-pick-pdf-button" accessibilityRole="button">
          <Card style={styles.pickCard}>
            <MaterialCommunityIcons name={file ? "file-pdf-box" : "file-upload-outline"} size={36} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.pickTitle} numberOfLines={1} testID="importa-file-name">
                {file ? file.name : "Scegli il PDF"}
              </Text>
              <Text style={styles.sub}>{file ? `${(file.size ?? 0) < 1024 ? "< 1" : Math.round((file.size ?? 0) / 1024)} KB · tocca per cambiare` : "Dal telefono, da Drive o dalle email"}</Text>
            </View>
          </Card>
        </Pressable>
        {reading ? (
          <View style={styles.aiRow} testID="importa-ai-reading">
            <ActivityIndicator color={colors.brandPrimary} />
            <Text style={styles.sub}>L&apos;IA sta leggendo il PDF…</Text>
          </View>
        ) : aiNote ? (
          <View style={styles.aiRow} testID="importa-ai-note">
            <MaterialCommunityIcons name="creation" size={18} color={colors.brandPrimary} />
            <Text style={[styles.sub, { flex: 1 }]}>{aiNote}</Text>
          </View>
        ) : null}
        <Input label="Numero fattura (come sul PDF)" testID="importa-input-numero" value={number} onChangeText={setNumber} placeholder="Es. 125/2026 — vuoto = automatico" />
        <View>
          <Text style={styles.label}>Cliente</Text>
          <Pressable onPress={() => setPicker(true)} style={styles.select} testID="importa-customer-select" accessibilityRole="button">
            <Text style={[styles.selectText, { color: selected ? colors.onSurface : colors.muted }]}>{selected ? selected.name : "Scegli dalla rubrica"}</Text>
            <MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} />
          </Pressable>
        </View>
        {!customerId ? <Input label="…oppure nome cliente" testID="importa-input-cliente" value={customerName} onChangeText={setCustomerName} placeholder="Cliente non in rubrica" /> : null}
        <Input label="Importo totale (€)" testID="importa-input-importo" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0,00" />
        <DateField label="Data emissione" testID="importa-input-emissione" value={issue} onChange={setIssue} />
        <DateField label="Scadenza" testID="importa-input-scadenza" value={due} onChange={setDue} />
        <SwitchRow label="Già pagata" value={paid} onChange={setPaid} testID="importa-switch-pagata" />
        {error ? (
          <Text style={styles.error} testID="importa-error">
            {error}
          </Text>
        ) : null}
        <View style={{ height: 120 + insets.bottom }} />
      </KeyboardAwareScrollView>
      <KeyboardStickyView style={[styles.sticky, { paddingBottom: insets.bottom + 8 }]} offset={{ closed: 0, opened: -12 }}>
        <Button label="Importa fattura" icon="upload" onPress={submit} loading={busy} disabled={reading} full testID="importa-save-button" />
      </KeyboardStickyView>
      <SelectSheet
        visible={picker}
        title="Seleziona cliente"
        options={(customersQ.data ?? []).map((c) => ({ value: c.id, label: c.name, sub: c.company || undefined }))}
        value={customerId}
        onSelect={setCustomerId}
        onClose={() => setPicker(false)}
        testID="importa-customer-picker"
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.md },
  pickCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderStyle: "dashed", borderColor: colors.brandPrimary },
  pickTitle: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  label: { fontSize: fontSizes.sm, color: colors.muted, marginBottom: 6, fontWeight: "600" },
  select: { height: 48, borderWidth: 1, borderRadius: 12, backgroundColor: colors.surfaceTertiary, borderColor: colors.border, paddingHorizontal: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  selectText: { fontSize: fontSizes.lg, flex: 1 },
  error: { color: colors.error, fontSize: fontSizes.sm },
  aiRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
}));
