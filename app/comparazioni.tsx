// Archivio comparazioni: tabelle di corrispondenza (pompanti, iniettori, pompe…) salvate sul telefono, consultate anche da Diesel AI.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { safeBack } from "@/src/navigation";
import { COMPARE_CATEGORIES, deleteCompare, listCompare, parseTable, saveCompare, searchCompare, type CompareCard, type CompareCategory } from "@/src/local/compare";
import { Badge, Button, Card, Chip, ConfirmDialog, EmptyState, FAB, Header, IconButton, Input, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes } from "@/src/theme";

interface Draft { id?: string; category: CompareCategory; brand: string; code: string; equivalents: string; applications: string; notes: string; source: string }
const EMPTY: Draft = { category: "Pompanti", brand: "", code: "", equivalents: "", applications: "", notes: "", source: "" };

export default function ComparazioniRoute() {
  return (
    <Protected>
      <Comparazioni />
    </Protected>
  );
}

function Comparazioni() {
  const styles = useStyles();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [all, setAll] = useState<CompareCard[]>([]);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string>("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<CompareCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => void listCompare().then(setAll), []);
  useFocusEffect(reload);

  const shown = useMemo(() => searchCompare(all, query, cat || undefined), [all, query, cat]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  const save = async () => {
    if (!draft) return;
    try {
      await saveCompare(draft as never);
      toast.show(draft.id ? "Scheda aggiornata" : "Scheda salvata nell'archivio comparazioni");
      setDraft(null);
      setError(null);
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore di salvataggio");
    }
  };

  const importTable = async () => {
    if (!draft || paste === null) return;
    const rows = parseTable(paste, { category: draft.category, brand: draft.brand.trim(), source: draft.source.trim() });
    if (!rows.length) return setError("Nessuna riga riconosciuta: una riga per codice, colonne separate da punto e virgola");
    try {
      for (const r of rows) await saveCompare(r);
      toast.show(`${rows.length} ${rows.length === 1 ? "scheda salvata" : "schede salvate"}`);
      setDraft(null);
      setPaste(null);
      setError(null);
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore di salvataggio");
    }
  };

  if (draft) {
    const close = () => {
      setDraft(null);
      setPaste(null);
      setError(null);
    };
    return (
      <Screen testID="comparazioni-form">
        <Header title={draft.id ? "Modifica scheda" : paste !== null ? "Incolla tabella" : "Nuova scheda"} subtitle="Archivio comparazioni" onBack={close} />
        <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 40 }} bottomOffset={40} keyboardShouldPersistTaps="handled">
          <View style={styles.wide}>
            <View style={styles.chips}>
              {COMPARE_CATEGORIES.map((c) => (
                <Chip key={c} label={c} selected={draft.category === c} onPress={() => set("category", c)} testID={`cmp-cat-${c}`} />
              ))}
            </View>
            <Input label={paste !== null ? "Marca dei codici della prima colonna" : "Marca"} value={draft.brand} onChangeText={(v) => set("brand", v)} placeholder="Es. Bosch" testID="cmp-brand" />
            {paste !== null ? (
              <Input
                label="Righe della tabella"
                value={paste}
                onChangeText={setPaste}
                multiline
                autoCapitalize="characters"
                placeholder={"Una riga per codice:\ncodice ; equivalenti, separati da virgola ; applicazioni, separate da virgola ; note\n\n2418455129 ; Delphi 9H5019, OMAP 1418415066 ; Fiat 640, Fiat 780 ; corsa 8 mm"}
                hint="Le colonne si separano con punto e virgola (o tabulazione, se copi da un foglio di calcolo)."
                testID="cmp-paste"
              />
            ) : (
              <>
                <Input label="Codice principale *" value={draft.code} onChangeText={(v) => set("code", v)} autoCapitalize="characters" placeholder="Es. 2 418 455 129" testID="cmp-code" />
                <Input label="Codici equivalenti (uno per riga)" value={draft.equivalents} onChangeText={(v) => set("equivalents", v)} multiline autoCapitalize="characters" placeholder={"Delphi 9H5019\nOMAP 1418415066"} testID="cmp-equivalents" />
                <Input label="Applicazioni: mezzi, motori, pompe (una per riga)" value={draft.applications} onChangeText={(v) => set("applications", v)} multiline placeholder={"Fiat 640 · motore 8035.04\nPompa Bosch PES 3A"} testID="cmp-applications" />
                <Input label="Note tecniche" value={draft.notes} onChangeText={(v) => set("notes", v)} multiline placeholder="Diametro, corsa, differenze da controllare…" testID="cmp-notes" />
              </>
            )}
            <Input label="Fonte (documento o tabella)" value={draft.source} onChangeText={(v) => set("source", v)} placeholder="Es. Tabella pompanti Bosch 1998" testID="cmp-source" />
            {error ? <Text style={styles.error} testID="cmp-error">{error}</Text> : null}
            <View style={styles.row}>
              <Button label="Annulla" variant="secondary" onPress={close} style={{ flex: 1 }} testID="cmp-cancel" />
              <Button label={paste !== null ? "Salva le righe" : "Salva scheda"} icon="check" onPress={paste !== null ? importTable : save} style={{ flex: 2 }} testID="cmp-save" />
            </View>
            {!draft.id && paste === null ? <Button label="Incolla una tabella intera" icon="table-arrow-down" variant="ghost" onPress={() => { setPaste(""); setError(null); }} testID="cmp-open-paste" /> : null}
          </View>
        </KeyboardAwareScrollView>
      </Screen>
    );
  }

  return (
    <Screen testID="comparazioni-screen">
      <Header title="Comparazioni" subtitle={`${all.length} schede · consultate da Diesel AI`} onBack={() => safeBack(router)} />
      <FlatList
        data={shown}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 120 }}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
            <Input value={query} onChangeText={setQuery} placeholder="Cerca codice, marca, mezzo o nota…" autoCapitalize="characters" right={query ? <IconButton icon="close" onPress={() => setQuery("")} testID="cmp-search-clear" /> : undefined} testID="cmp-search" />
            <View style={styles.chips}>
              <Chip label="Tutte" selected={!cat} onPress={() => setCat("")} testID="cmp-filter-tutte" />
              {COMPARE_CATEGORIES.filter((c) => all.some((x) => x.category === c)).map((c) => (
                <Chip key={c} label={c} selected={cat === c} onPress={() => setCat(cat === c ? "" : c)} testID={`cmp-filter-${c}`} />
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          all.length === 0 ? (
            <EmptyState icon="table-search" title="Archivio vuoto" message="Salva qui le corrispondenze delle tue tabelle (codici pompanti, equivalenti, applicazioni). Diesel AI le consulta prima di rispondere e non inventa quelle che mancano." />
          ) : (
            <EmptyState icon="table-search" title="Nessuna corrispondenza" message={`"${query.trim() || cat}" non è presente nell'archivio comparazioni.`} />
          )
        }
        renderItem={({ item }) => (
          <Card testID={`cmp-item-${item.id}`}>
            <View style={styles.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.titleRow}>
                  <Text style={styles.code}>{item.code}</Text>
                  {item.brand ? <Text style={styles.brand}>{item.brand}</Text> : null}
                  <Badge label={item.category} tone="neutral" />
                </View>
                {item.equivalents.length ? <Text style={styles.body}>= {item.equivalents.join("  ·  ")}</Text> : <Text style={styles.sub}>Nessun equivalente indicato</Text>}
                {item.applications.length ? <Text style={styles.sub}>Applicazioni: {item.applications.join(" · ")}</Text> : null}
                {item.notes ? <Text style={styles.sub}>{item.notes}</Text> : null}
                {item.source ? <Text style={styles.source}>Fonte: {item.source}</Text> : null}
              </View>
              <View>
                <IconButton icon="pencil" onPress={() => { setError(null); setDraft({ id: item.id, category: item.category, brand: item.brand, code: item.code, equivalents: item.equivalents.join("\n"), applications: item.applications.join("\n"), notes: item.notes, source: item.source }); }} testID={`cmp-edit-${item.id}`} />
                <IconButton icon="delete-outline" tone="danger" onPress={() => setToDelete(item)} testID={`cmp-delete-${item.id}`} />
              </View>
            </View>
          </Card>
        )}
      />
      <FAB label="Nuova scheda" icon="plus" onPress={() => { setError(null); setDraft({ ...EMPTY, category: (cat as CompareCategory) || "Pompanti" }); }} bottom={insets.bottom} testID="cmp-new" />
      <ConfirmDialog
        visible={!!toDelete}
        title="Eliminare la scheda?"
        message={toDelete ? `${toDelete.code}${toDelete.brand ? ` (${toDelete.brand})` : ""} verrà tolta dall'archivio comparazioni.` : ""}
        onConfirm={async () => {
          if (toDelete) await deleteCompare(toDelete.id);
          setToDelete(null);
          reload();
        }}
        onCancel={() => setToDelete(null)}
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  wide: { width: "100%", maxWidth: 760, alignSelf: "center", gap: spacing.md },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  code: { color: c.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, letterSpacing: 0.5 },
  brand: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  body: { color: c.onSurface, fontSize: fontSizes.base },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  source: { color: c.muted, fontSize: fontSizes.sm, fontStyle: "italic" },
  error: { color: c.error, fontSize: fontSizes.sm },
}));
