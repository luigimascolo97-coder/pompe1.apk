// Controllo archivio: segnalazioni per sezione con azione rapida sul posto (anteprima + conferma o mini-box numerico)
// e "Chiedi consigli a Diesel AI" (sola lettura, voce opzionale).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Modal, RefreshControl, SectionList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected } from "@/src/lib/auth";
import { parseImporto } from "@/src/lib/format";
import { checkArchive, SECTIONS, type Issue, type Section } from "@/src/local/quality";
import { AiAdviceBox } from "@/src/components/ai-advice-box";
import { Badge, Button, Card, Chip, ChipRow, ConfirmDialog, EmptyState, Header, Input, LoadingView, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, radius, spacing, fontSizes, useTheme } from "@/src/theme";

export default function ControlloScreen() {
  return (
    <Protected>
      <Controllo />
    </Protected>
  );
}

function Controllo() {
  const styles = useStyles();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [only, setOnly] = useState<Section | null>(null);
  const [pending, setPending] = useState<Issue | null>(null);
  const [running, setRunning] = useState(false);
  const q = useQuery({ queryKey: ["archive-check"], queryFn: () => checkArchive() });
  const sections = useMemo(
    () => SECTIONS.filter((s) => !only || s === only).map((s) => ({ title: s, data: (q.data ?? []).filter((i) => i.section === s) })).filter((s) => s.data.length),
    [q.data, only],
  );
  const alte = (q.data ?? []).filter((i) => i.severity === "alta").length;

  const done = async (msg: string) => {
    toast.show(msg);
    setPending(null);
    await qc.invalidateQueries();
  };
  const runConfirm = async () => {
    if (pending?.fix?.kind !== "confirm") return;
    setRunning(true);
    try {
      await pending.fix.run();
      await done("Sistemato");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Non riuscito", "error");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Screen testID="controllo-screen">
      <Header title="Controllo archivio" subtitle={q.data ? `${q.data.filter((i) => i.severity !== "bassa").length} da sistemare · ${alte} importanti · ${q.data.filter((i) => i.severity === "bassa").length} consigli` : undefined} onBack={() => safeBack(router)} />
      <ChipRow>
        <Chip label={`Tutte (${q.data?.length ?? 0})`} selected={!only} onPress={() => setOnly(null)} testID="controllo-all" />
        {SECTIONS.map((s) => (
          <Chip key={s} label={`${s} (${(q.data ?? []).filter((i) => i.section === s).length})`} selected={only === s} onPress={() => setOnly(only === s ? null : s)} testID={`controllo-sec-${SECTIONS.indexOf(s)}`} />
        ))}
      </ChipRow>
      {q.isLoading ? (
        <LoadingView label="Controllo i dati del telefono…" />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(i) => i.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
          ListHeaderComponent={
            <Card style={{ marginBottom: spacing.md }}>
              <AiAdviceBox
                label="Chiedi consigli a Diesel AI"
                topic="Analizza l'intero archivio dell'officina e dai consigli pratici: margini sui ricambi, aumento spese ricambisti/ferramenta, scadenze imminenti, lavori chiusi senza prezzo, rotazione dei ricambi."
                data={() => (q.data ?? []).slice(0, 80).map((i) => ({ sezione: i.section, priorita: i.severity, titolo: i.title, dettaglio: i.detail }))}
                testID="controllo-ai"
              />
            </Card>
          }
          renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title} · {section.data.length}</Text>}
          ListEmptyComponent={<EmptyState icon="check-decagram-outline" title="Archivio in ordine" message="Nessuna anomalia, scadenza o doppione trovato." />}
          renderItem={({ item }) => (
            <Card testID={`issue-${item.id}`} style={{ marginBottom: spacing.sm }}>
              <View style={styles.top}>
                <Badge label={item.severity === "alta" ? "Importante" : item.severity === "media" ? "Da vedere" : "Consiglio"} tone={item.severity === "alta" ? "error" : item.severity === "media" ? "warning" : "neutral"} />
              </View>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.detail}>{item.detail}</Text>
              <View style={styles.actions}>
                {item.open ? <Button label="Apri" size="sm" variant="ghost" icon="open-in-new" onPress={() => router.push(item.open as never)} testID={`issue-open-${item.id}`} /> : null}
                {item.fix ? <Button label={item.fix.label} size="sm" icon={item.fix.kind === "amount" ? "pencil-outline" : "auto-fix"} onPress={() => setPending(item)} testID={`issue-fix-${item.id}`} /> : null}
              </View>
            </Card>
          )}
        />
      )}
      <ConfirmDialog
        visible={pending?.fix?.kind === "confirm"}
        title="Confermi?"
        message={pending?.fix?.preview ?? ""}
        confirmLabel="Conferma e applica"
        destructive={false}
        loading={running}
        onConfirm={runConfirm}
        onCancel={() => setPending(null)}
      />
      <AmountBox issue={pending?.fix?.kind === "amount" ? pending : null} onClose={() => setPending(null)} onDone={() => void done("Salvato")} />
    </Screen>
  );
}

// mini-box numerico (prezzo, giacenza, quantità) con conferma immediata
function AmountBox({ issue, onClose, onDone }: { issue: Issue | null; onClose: () => void; onDone: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fix = issue?.fix?.kind === "amount" ? issue.fix : null;
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (issue && shownFor !== issue.id) {
    setShownFor(issue.id);
    setValue(fix?.initial != null ? String(fix.initial).replace(".", ",") : "");
    setErr(null);
  }
  const save = async () => {
    const n = parseImporto(value);
    if (!fix || isNaN(n) || n < 0) return setErr("Valore non valido");
    setBusy(true);
    try {
      await fix.run(n);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Non riuscito");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={!!fix} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="amount-box">
          <Text style={styles.title}>{fix?.label}</Text>
          <Text style={styles.detail}>{fix?.preview}</Text>
          <Input value={value} onChangeText={(v) => { setValue(v); setErr(null); }} keyboardType="decimal-pad" autoFocus placeholder="0,00" testID="amount-input" />
          {err ? <Text style={{ color: colors.error }}>{err}</Text> : null}
          <View style={styles.actions}>
            <Button label="Annulla" variant="ghost" size="sm" onPress={onClose} style={{ flex: 1 }} testID="amount-cancel" />
            <Button label="Conferma" icon="check" size="sm" onPress={save} loading={busy} style={{ flex: 1 }} testID="amount-confirm" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  section: { color: c.brandPrimary, fontSize: fontSizes.base, fontWeight: "800", textTransform: "uppercase", marginTop: spacing.md, marginBottom: spacing.sm },
  top: { flexDirection: "row", alignItems: "center", marginBottom: spacing.xs },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  detail: { color: c.muted, fontSize: fontSizes.sm, marginTop: 2 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm, marginTop: spacing.sm },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
}));
