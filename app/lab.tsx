// Lab: centro di controllo avanzato. Ricerca, sezioni, profili, esporta/importa configurazione, diagnostica archivio locale.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Switch, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { exportConfig, importConfig, LAB_DEFS, LAB_SECTIONS, listProfiles, resetLab, saveProfile, setLab, useLab, type LabDef } from "@/src/lib/lab";
import { LOCAL_KEYS } from "@/src/local/backup";
import { db } from "@/src/local/store";
import { safeBack } from "@/src/navigation";
import { storage } from "@/src/utils/storage";
import { GeminiModelPicker } from "@/src/components/gemini-model-picker";
import { Badge, Button, Card, Chip, ConfirmDialog, Header, Input, MaterialCommunityIcons, SectionTitle } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

export default function LabRoute() {
  return (
    <Protected>
      <Lab />
    </Protected>
  );
}

// conteggi e spazio dell'archivio sul telefono + controllo dell'indice codici
async function diagnostics() {
  const d = await db();
  const parts = d.parts.filter((p) => !p.deleted_at);
  const codes = new Map<string, number>();
  for (const p of parts) {
    const k = `${(p.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")}|${p.vehicle_id ?? ""}`;
    if (!k.startsWith("|")) codes.set(k, (codes.get(k) ?? 0) + 1);
  }
  let bytes = 0;
  for (const k of [...LOCAL_KEYS, "cache:/api/jobs", "cache:/api/customers", "cache:/api/invoices", "cache:/api/expenses"]) bytes += JSON.stringify((await storage.getItem(k, null as never)) ?? "").length;
  const n = async (k: string) => {
    const v = (await storage.getItem(k, null as never)) as unknown;
    return Array.isArray(v) ? v.length : Array.isArray((v as { items?: unknown[] } | null)?.items) ? (v as { items: unknown[] }).items.length : v && typeof v === "object" ? Object.keys(v).length : 0;
  };
  return {
    rows: [["Ricambi", parts.length], ["Movimenti magazzino", d.moves.length], ["Lavori", await n("cache:/api/jobs")], ["Clienti", await n("cache:/api/customers")], ["Fatture", await n("cache:/api/invoices")], ["Spese", await n("cache:/api/expenses")], ["Foto ricambi", await n("part_photos_v1")], ["Gruppi equivalenti", await n("equiv_groups_v1")], ["Auto aggiunte EOBD", await n("cars_v1")]] as [string, number][],
    kb: Math.round(bytes / 1024),
    noCode: parts.filter((p) => !(p.code ?? "").trim()).length,
    dupCodes: [...codes.values()].filter((c) => c > 1).length,
    orphanMoves: d.moves.filter((m) => !d.parts.some((p) => p.id === m.part_id)).length,
  };
}

function Lab() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const values = useLab();
  const [search, setSearch] = useState("");
  const [reset, setReset] = useState(false);
  const [diag, setDiag] = useState(false);
  const [names, setNames] = useState(["", "", ""]);
  const [cfg, setCfg] = useState("");
  const profQ = useQuery({ queryKey: ["lab-profiles"], queryFn: listProfiles });
  const diagQ = useQuery({ queryKey: ["lab-diag"], queryFn: diagnostics, enabled: diag });
  const q = search.trim().toLowerCase();
  const match = (d: LabDef) => !q || `${d.label} ${d.hint ?? ""} ${LAB_SECTIONS[d.sec]} ${(d.opts ?? []).map((o) => o[1]).join(" ")}`.toLowerCase().includes(q);

  const row = (d: LabDef) => {
    const v = values[d.k];
    const tag = d.st === "soon" ? <Badge label="In arrivo" tone="neutral" /> : d.st === "lock" ? <Badge label="Sempre attivo" tone="success" /> : null;
    return (
      <View key={d.k} style={styles.item} testID={`lab-${d.k}`}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.label}>{d.label}</Text>
            {d.hint ? <Text style={styles.sub}>{d.hint}</Text> : null}
          </View>
          {tag}
          {!d.opts && typeof d.def === "boolean" ? <Switch value={!!v} disabled={d.st === "lock"} onValueChange={(x) => void setLab({ [d.k]: x })} trackColor={{ true: colors.brandPrimary, false: colors.border }} testID={`lab-${d.k}-switch`} /> : null}
        </View>
        {d.opts ? (
          <View style={styles.wrap}>
            {d.opts.map(([val, label]) => (
              <Chip key={String(val)} label={label} selected={v === val} onPress={() => void setLab({ [d.k]: val })} testID={`lab-${d.k}-${val}`} />
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.screen} testID="lab-screen">
      <Header title="Lab" subtitle="Impostazioni avanzate · salvate sul telefono" onBack={() => safeBack(router)} />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 60 }} bottomOffset={40} keyboardShouldPersistTaps="handled">
        <View style={styles.search}>
          <MaterialCommunityIcons name="magnify" size={20} color={colors.muted} />
          <TextInput value={search} onChangeText={setSearch} placeholder="Cerca un'impostazione…" placeholderTextColor={colors.muted} style={styles.searchInput} autoCorrect={false} testID="lab-search" />
          {search ? <Pressable onPress={() => setSearch("")} hitSlop={12} testID="lab-search-clear"><MaterialCommunityIcons name="close-circle" size={20} color={colors.muted} /></Pressable> : null}
        </View>
        <Text style={styles.sub}>“In arrivo” = la scelta viene salvata ma non cambia ancora il comportamento dell&apos;app. I cursori sono selettori a scatti.</Text>

        {LAB_SECTIONS.map((title, i) => {
          const defs = LAB_DEFS.filter((d) => d.sec === i && match(d));
          if (!defs.length) return null;
          return (
            <View key={title} style={{ gap: spacing.sm }}>
              <SectionTitle>{title}</SectionTitle>
              <Card style={{ gap: spacing.md }}>
                {defs.map(row)}
                {i === 4 && !q ? <GeminiModelPicker /> : null}
              </Card>
            </View>
          );
        })}

        {!q ? (
          <>
            <SectionTitle>Profili</SectionTitle>
            <Card style={{ gap: spacing.md }}>
              {[0, 1, 2].map((s) => {
                const p = profQ.data?.[s];
                return (
                  <View key={s} style={{ gap: spacing.sm }} testID={`lab-profile-${s}`}>
                    <View style={styles.row}>
                      <Input value={names[s]} onChangeText={(t) => setNames(names.map((n, j) => (j === s ? t : n)))} placeholder={p?.name ?? ["Banco Prova", "Giro Furgone", "Notturno"][s]} style={{ flex: 1 }} testID={`lab-profile-${s}-name`} />
                      <Button label="Salva" size="sm" variant="secondary" onPress={() => void saveProfile(s, names[s] || p?.name || ["Banco Prova", "Giro Furgone", "Notturno"][s]).then(() => { qc.invalidateQueries({ queryKey: ["lab-profiles"] }); toast.show("Profilo salvato"); })} testID={`lab-profile-${s}-save`} />
                      <Button label="Usa" size="sm" disabled={!p} onPress={() => p && void setLab(p.values).then(() => toast.show(`Profilo ${p.name} attivo`))} testID={`lab-profile-${s}-use`} />
                    </View>
                  </View>
                );
              })}
            </Card>

            <SectionTitle>Solo configurazione</SectionTitle>
            <Card style={{ gap: spacing.sm }}>
              <Button label="Esporta configurazione" icon="export-variant" size="sm" variant="secondary" onPress={() => setCfg(exportConfig())} testID="lab-export" />
              <Input value={cfg} onChangeText={setCfg} placeholder="Qui compare il testo da copiare; per importare incolla il testo di un altro telefono" multiline testID="lab-config-text" />
              <Button label="Importa configurazione" icon="import" size="sm" disabled={!cfg.trim()} onPress={() => void importConfig(cfg).then(() => toast.show("Configurazione importata")).catch((e) => toast.show(e instanceof Error ? e.message : "Errore", "error"))} testID="lab-import" />
            </Card>

            <SectionTitle>Diagnostica archivio locale</SectionTitle>
            <Card style={{ gap: spacing.sm }}>
              <View style={styles.row}>
                <Text style={[styles.label, { flex: 1 }]}>Mostra diagnostica</Text>
                <Switch value={diag} onValueChange={setDiag} trackColor={{ true: colors.brandPrimary, false: colors.border }} testID="lab-diag-switch" />
              </View>
              {diag && diagQ.data ? (
                <View style={{ gap: 4 }} testID="lab-diag">
                  {diagQ.data.rows.map(([l, n]) => <Text key={l} style={styles.sub}>{l}: {n}</Text>)}
                  <Text style={styles.sub}>Spazio dati (senza file foto): circa {diagQ.data.kb} KB</Text>
                  <Text style={[styles.sub, { color: diagQ.data.dupCodes || diagQ.data.orphanMoves ? colors.warning : colors.success }]}>
                    Indice codici: {diagQ.data.dupCodes} codici doppi nello stesso deposito · {diagQ.data.noCode} articoli senza codice · {diagQ.data.orphanMoves} movimenti di articoli eliminati o non trovati
                  </Text>
                </View>
              ) : null}
            </Card>

            <Button label="Ripristina tutto ai predefiniti" icon="backup-restore" variant="secondary" onPress={() => setReset(true)} testID="lab-reset" />
          </>
        ) : null}
      </KeyboardAwareScrollView>
      <ConfirmDialog visible={reset} title="Ripristinare il Lab?" message="Tutte le impostazioni avanzate tornano ai valori predefiniti. I profili salvati restano." onConfirm={() => void resetLab().then(() => { setReset(false); toast.show("Impostazioni ripristinate"); })} onCancel={() => setReset(false)} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  search: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 48, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border },
  searchInput: { flex: 1, color: c.onSurface, fontSize: fontSizes.base, paddingVertical: 0 },
  item: { gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  label: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
}));
