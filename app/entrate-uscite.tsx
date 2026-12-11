// Flusso Entrate e Uscite: filtri per periodo e stato, totali, ripartizione per categoria, IVA,
// cambio stato con un tocco e importazione fatture Aruba (PDF, ZIP/XML/CSV) con anteprima e conferma.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected } from "@/src/lib/auth";
import { eur, fmtDate } from "@/src/lib/format";
import { loadFlows, PERIOD_LABELS, periodStart, toggleFlow, totals, type Flow, type Period } from "@/src/lib/finance";
import { applyArubaDocs, readArubaFiles, type ArubaDoc } from "@/src/lib/aruba";
import { setPrefs, usePrefs } from "@/src/lib/prefs";
import { HBars } from "@/src/components/bar-chart";
import { Badge, Button, Card, Chip, ChipRow, Header, Input, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, radius, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

const STATUS = [
  ["tutte", "Tutte"], ["in", "Solo Entrate"], ["out", "Solo Uscite"], ["da_pagare", "Da pagare"], ["pagate", "Pagate"], ["da_incassare", "Da incassare"], ["incassate", "Incassate"],
] as const;
type Status = (typeof STATUS)[number][0];

export default function EntrateUsciteRoute() {
  return (
    <Protected>
      <EntrateUscite />
    </Protected>
  );
}

function EntrateUscite() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const [period, setPeriod] = useState<Period>("mese");
  const [status, setStatus] = useState<Status>("tutte");
  const [busyId, setBusyId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["flows"], queryFn: loadFlows });

  const inPeriod = useMemo(() => (q.data?.flows ?? []).filter((f) => f.date >= periodStart(period)), [q.data, period]);
  const list = useMemo(
    () =>
      inPeriod.filter((f) =>
        status === "tutte" ? true : status === "in" ? f.kind === "in" : status === "out" ? f.kind === "out"
          : status === "da_pagare" ? f.kind === "out" && !f.done : status === "pagate" ? f.kind === "out" && f.done
          : status === "da_incassare" ? f.kind === "in" && !f.done : f.kind === "in" && f.done,
      ),
    [inPeriod, status],
  );
  const t = useMemo(() => totals(inPeriod), [inPeriod]);

  const toggle = async (f: Flow) => {
    setBusyId(f.id);
    try {
      await toggleFlow(f);
      toast.show(f.kind === "in" ? (f.done ? "Segnata da incassare" : "Segnata incassata") : f.done ? "Segnata da pagare" : "Segnata pagata");
      await qc.invalidateQueries();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Non riuscito", "error");
    } finally {
      setBusyId(null);
    }
  };

  const header = (
    <View style={{ gap: spacing.md }}>
      <View style={styles.kpis}>
        <Kpi label="Entrate" value={t.inTot} sub={`Incassate ${eur(t.inDone)} · da incassare ${eur(t.inOpen)}`} color={colors.success} testID="eu-kpi-in" />
        <Kpi label="Uscite" value={t.outTot} sub={`Pagate ${eur(t.outDone)} · da pagare ${eur(t.outOpen)}`} color={colors.error} testID="eu-kpi-out" />
        <Kpi label="Margine netto" value={t.margin} sub={`IVA vendite ${eur(t.vatIn)} · acquisti ${eur(t.vatOut)} · saldo ${eur(t.vatIn - t.vatOut)}`} color={t.margin >= 0 ? colors.brandPrimary : colors.error} testID="eu-kpi-margin" />
      </View>
      {q.data?.unbilled.count ? (
        <Text style={styles.sub}>Lavori completati non ancora fatturati: {q.data.unbilled.count} · {eur(q.data.unbilled.total)}</Text>
      ) : null}
      {t.cats.length ? (
        <Card>
          <Text style={styles.cardTitle}>Uscite per categoria</Text>
          <HBars rows={t.cats.map((c) => ({ label: c.cat, value: c.amount, note: `${c.pct}%`, color: c.cat.startsWith("Ricambi") ? colors.brandPrimary : c.cat.startsWith("Utenze") ? colors.info : c.cat.startsWith("Flotta") ? colors.warning : colors.muted }))} testID="eu-cats" />
        </Card>
      ) : null}
      <View style={styles.row}>
        <Button label="Grafici e analisi AI" icon="chart-bar" variant="secondary" size="sm" onPress={() => router.push("/grafici")} style={{ flex: 1 }} testID="eu-grafici" />
        <Button label="Margini ricambi" icon="cash-multiple" variant="secondary" size="sm" onPress={() => router.push("/margini")} style={{ flex: 1 }} testID="eu-margini" />
      </View>
      <ArubaImport onDone={() => void qc.invalidateQueries()} />
      <ChipRow>
        {STATUS.map(([v, l]) => (
          <Chip key={v} label={l} selected={status === v} onPress={() => setStatus(v)} testID={`eu-status-${v}`} />
        ))}
      </ChipRow>
    </View>
  );

  return (
    <Screen testID="entrate-uscite-screen">
      <Header title="Entrate e Uscite" subtitle={PERIOD_LABELS[period]} onBack={() => safeBack(router)} />
      <ChipRow>
        {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
          <Chip key={p} label={PERIOD_LABELS[p]} selected={period === p} onPress={() => setPeriod(p)} testID={`eu-period-${p}`} />
        ))}
      </ChipRow>
      {q.isLoading ? (
        <LoadingView />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(f) => f.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 40 }}
          initialNumToRender={20}
          ListEmptyComponent={<Text style={styles.sub}>Nessun movimento per i filtri scelti.</Text>}
          renderItem={({ item: f }) => (
            <View style={styles.flow} testID={`eu-row-${f.id}`}>
              <MaterialCommunityIcons name={f.kind === "in" ? "arrow-down-bold-circle-outline" : "arrow-up-bold-circle-outline"} size={26} color={f.kind === "in" ? colors.success : colors.error} />
              <View style={{ flex: 1 }}>
                <Text style={styles.flowTitle} numberOfLines={1}>{f.party || f.title}</Text>
                <Text style={styles.sub} numberOfLines={1}>{f.title} · {fmtDate(f.date)}{!f.done && f.due ? ` · scade ${fmtDate(f.due)}` : ""}</Text>
                <Text style={styles.sub} numberOfLines={1}>{f.category}</Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Text style={[styles.amount, { color: f.kind === "in" ? colors.success : colors.onSurface }]}>{eur(f.amount)}</Text>
                {f.source === "fleet" ? (
                  <Badge label="Pagata" tone="neutral" />
                ) : (
                  <Pressable onPress={() => void toggle(f)} disabled={busyId === f.id} hitSlop={8} accessibilityRole="button" testID={`eu-toggle-${f.id}`}>
                    <Badge label={busyId === f.id ? "…" : f.kind === "in" ? (f.done ? "Incassata ⇄" : "Da incassare ⇄") : f.done ? "Pagata ⇄" : "Da pagare ⇄"} tone={f.done ? "success" : f.kind === "in" ? "info" : "warning"} />
                  </Pressable>
                )}
              </View>
            </View>
          )}
        />
      )}
    </Screen>
  );
}

function Kpi({ label, value, sub, color, testID }: { label: string; value: number; sub: string; color: string; testID: string }) {
  const styles = useStyles();
  return (
    <View style={styles.kpi} testID={testID}>
      <Text style={styles.sub}>{label}</Text>
      <Text style={[styles.kpiValue, { color }]} adjustsFontSizeToFit numberOfLines={1}>{eur(value)}</Text>
      <Text style={styles.small}>{sub}</Text>
    </View>
  );
}

// Importazione Aruba: lettura locale a blocchi, anteprima (emesse/ricevute, doppioni) e "Conferma e applica"
function ArubaImport({ onDone }: { onDone: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { myVat } = usePrefs();
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [docs, setDocs] = useState<ArubaDoc[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const pick = async (types: string[]) => {
    const r = await DocumentPicker.getDocumentAsync({ type: types, multiple: true, copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.length) return;
    setProgress({ label: "Avvio…", pct: 0 });
    try {
      const out = await readArubaFiles(r.assets.map((a) => ({ uri: a.uri, name: a.name ?? "file" })), myVat, (label, pct) => setProgress({ label, pct }));
      setDocs(out.docs);
      setErrors(out.errors);
      if (!out.docs.length) toast.show("Nessuna fattura trovata nei file", "error");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Importazione non riuscita", "error");
    } finally {
      setProgress(null);
    }
  };

  const setKind = (id: string, kind: ArubaDoc["kind"]) => setDocs((d) => (d ?? []).map((x) => (x.id === id ? { ...x, kind } : x)));
  const fresh = (docs ?? []).filter((d) => !d.dup);
  const unknown = fresh.filter((d) => d.kind === "?");
  const apply = async () => {
    setProgress({ label: "Salvo…", pct: 0 });
    try {
      const r = await applyArubaDocs(fresh.filter((d) => d.kind !== "?"), (label, pct) => setProgress({ label, pct }));
      toast.show(`Aruba: ${r.entrate} entrate, ${r.uscite} uscite da pagare, ${r.articoli} articoli in Officina${r.errori ? ` · ${r.errori} errori` : ""}`, r.errori ? "error" : undefined);
      setDocs(null);
      onDone();
    } finally {
      setProgress(null);
    }
  };

  return (
    <Card style={{ gap: spacing.sm }} testID="aruba-import">
      <Text style={styles.cardTitle}>Importa da Aruba Fatturazione Elettronica</Text>
      <Input label="Partita IVA dell'officina (separa emesse e ricevute)" value={myVat} onChangeText={(v) => void setPrefs({ myVat: v.trim() })} keyboardType="numbers-and-punctuation" placeholder="es. 01234567890" testID="aruba-vat" />
      <Button label="Importa PDF Aruba" icon="file-pdf-box" onPress={() => void pick(["application/pdf"])} disabled={!!progress} testID="aruba-pdf" />
      <Button label="Importa Archivio Annuale Aruba (ZIP / XML / CSV)" icon="folder-zip-outline" variant="secondary" onPress={() => void pick(["application/zip", "application/x-zip-compressed", "text/xml", "application/xml", "text/csv", "application/pkcs7-mime", "*/*"])} disabled={!!progress} testID="aruba-zip" />
      <Text style={styles.small}>Il PDF viene letto da Gemini (serve internet); ZIP, XML e CSV sono elaborati sul telefono, anche senza rete.</Text>
      {progress ? (
        <View style={{ gap: 4 }} testID="aruba-progress">
          <Text style={styles.sub}>{progress.label}</Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round(progress.pct * 100)}%`, backgroundColor: colors.brandPrimary }]} />
          </View>
        </View>
      ) : null}
      {docs ? (
        <View style={{ gap: spacing.sm }} testID="aruba-preview">
          <Text style={styles.flowTitle}>
            {fresh.filter((d) => d.kind === "emessa").length} emesse (entrate) · {fresh.filter((d) => d.kind === "ricevuta").length} ricevute (uscite) · {docs.length - fresh.length} doppioni saltati
          </Text>
          {errors.map((e) => <Text key={e} style={[styles.small, { color: colors.error }]}>{e}</Text>)}
          {unknown.length ? <Text style={[styles.small, { color: colors.warning }]}>{unknown.length} senza direzione: indica la Partita IVA sopra e reimporta, oppure scegli qui sotto.</Text> : null}
          {fresh.slice(0, 60).map((d) => (
            <View key={d.id} style={styles.docRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.flowTitle} numberOfLines={1}>{d.party || "—"} · n. {d.number || "—"}</Text>
                <Text style={styles.small} numberOfLines={1}>{fmtDate(d.date)} · {eur(d.total)} (IVA {eur(d.vat)}) · {d.kind === "ricevuta" ? d.category : "Entrata"}{d.loadParts ? ` · ${d.lines.length} righe in Officina` : ""}</Text>
              </View>
              {d.kind === "?" ? (
                <View style={{ gap: 4 }}>
                  <Chip label="Emessa" selected={false} onPress={() => setKind(d.id, "emessa")} testID={`aruba-kind-in-${d.id}`} />
                  <Chip label="Ricevuta" selected={false} onPress={() => setKind(d.id, "ricevuta")} testID={`aruba-kind-out-${d.id}`} />
                </View>
              ) : null}
            </View>
          ))}
          {fresh.length > 60 ? <Text style={styles.small}>…e altre {fresh.length - 60}</Text> : null}
          <View style={styles.row}>
            <Button label="Annulla" variant="ghost" onPress={() => setDocs(null)} style={{ flex: 1 }} testID="aruba-cancel" />
            <Button label="Conferma e applica" icon="check" onPress={apply} disabled={!fresh.some((d) => d.kind !== "?") || !!progress} style={{ flex: 1 }} testID="aruba-apply" />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", gap: spacing.sm },
  kpis: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  kpi: { flexBasis: "30%", flexGrow: 1, minWidth: 150, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border, gap: 2 },
  kpiValue: { fontFamily: fonts.displayBold, fontSize: 26 },
  cardTitle: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700", marginBottom: spacing.sm },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  small: { color: c.muted, fontSize: 12 },
  flow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  flowTitle: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  amount: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  docRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.divider },
  track: { height: 8, borderRadius: 4, backgroundColor: c.surfaceTertiary, overflow: "hidden" },
  fill: { height: "100%" },
}));
