// Archivio tecnico (Tarature › Storiche / Teoria): schede con allegati, valori e testo estratti da Diesel AI.
// La lettura AI compila solo il modulo: si salva sempre con "Conferma e salva".
import * as DocumentPicker from "expo-document-picker";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { FlatList, Modal, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fileBase64, geminiGenerate } from "@/src/lib/gemini";
import { photoUri } from "@/src/local/photos";
import { deleteTech, keepTechFile, listTech, saveTech, searchTech, TECH_CATEGORIES, type TechDoc, type TechFile } from "@/src/local/techdocs";
import { Badge, Button, Card, Chip, ChipRow, EmptyState, FAB, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, radius, spacing, fontSizes, useTheme } from "@/src/theme";

type Draft = Partial<TechDoc> & { kind: TechDoc["kind"]; files: TechFile[] };

export function TechArchive({ kind, initialSearch = "" }: { kind: TechDoc["kind"]; initialSearch?: string }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState(initialSearch);
  const [cat, setCat] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const q = useQuery({ queryKey: ["techdocs"], queryFn: listTech });
  const list = useMemo(() => searchTech((q.data ?? []).filter((d) => d.kind === kind && (!cat || d.category === cat)), search), [q.data, kind, cat, search]);

  return (
    <View style={{ flex: 1 }} testID={`tech-${kind}`}>
      <View style={styles.searchWrap}>
        <Input placeholder={kind === "storica" ? "Cerca codice pompa, anno, valore…" : "Cerca argomento, pompa, iniettore…"} value={search} onChangeText={setSearch} testID="tech-search" />
      </View>
      <ChipRow>
        <Chip label="Tutte" selected={!cat} onPress={() => setCat(null)} testID="tech-cat-all" />
        {TECH_CATEGORIES.map((c) => <Chip key={c} label={c} selected={cat === c} onPress={() => setCat(cat === c ? null : c)} testID={`tech-cat-${c}`} />)}
      </ChipRow>
      <FlatList
        data={list}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 120 }}
        ListEmptyComponent={<EmptyState icon="file-document-multiple-outline" title={kind === "storica" ? "Nessuna taratura storica" : "Nessun documento"} message={kind === "storica" ? "Fotografa una vecchia slide: Diesel AI legge i valori, tu confermi." : "Carica PDF, foto di pagine o tabelle: Diesel AI li studia e li usa nelle risposte."} />}
        renderItem={({ item }) => (
          <Card onPress={() => setDraft({ ...item })} testID={`tech-item-${item.id}`}>
            <View style={styles.row}>
              {item.files.find((f) => f.mime.startsWith("image/")) ? <Image source={{ uri: photoUri(item.files.find((f) => f.mime.startsWith("image/"))!.ref) ?? undefined }} style={styles.thumb} contentFit="cover" /> : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>{item.title || item.pump_code}</Text>
                <Text style={styles.sub} numberOfLines={1}>{[item.pump_code, item.brand, item.year].filter(Boolean).join(" · ") || item.category}</Text>
                {item.values ? <Text style={styles.sub} numberOfLines={2}>{item.values}</Text> : null}
              </View>
              <Badge label={item.category} tone="neutral" />
            </View>
          </Card>
        )}
      />
      <FAB icon="plus" label={kind === "storica" ? "Slide storica" : "Documento"} onPress={() => setDraft({ kind, category: kind === "storica" ? "Slide storiche" : "Pompe", files: [] })} bottom={insets.bottom} testID="tech-add" />
      <Editor draft={draft} onClose={() => setDraft(null)} />
    </View>
  );
}

function Editor({ draft, onClose }: { draft: Draft | null; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft | null>(null);
  const [shown, setShown] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [doubts, setDoubts] = useState<string[]>([]);
  const [confirmDel, setConfirmDel] = useState(false);
  const insets = useSafeAreaInsets();
  if (draft !== shown) {
    setShown(draft);
    setD(draft);
    setDoubts([]);
    setConfirmDel(false);
  }
  if (!d) return null;
  const set = (p: Partial<Draft>) => setD({ ...d, ...p });
  const tag = (d.pump_code || d.title || "doc").replace(/\s+/g, "");

  const attach = async (src: "camera" | "gallery" | "file") => {
    try {
      let f: { uri: string; name: string; mime: string } | null = null;
      if (src === "file") {
        const r = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*", "text/plain"], copyToCacheDirectory: true });
        if (!r.canceled && r.assets[0]) f = { uri: r.assets[0].uri, name: r.assets[0].name, mime: r.assets[0].mimeType || (r.assets[0].name.endsWith(".pdf") ? "application/pdf" : "image/jpeg") };
      } else {
        if (src === "camera") {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) return void toast.show("Serve il permesso della fotocamera (Impostazioni del telefono)", "error");
        }
        const r = src === "camera" ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.6 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
        if (!r.canceled && r.assets[0]) f = { uri: r.assets[0].uri, name: r.assets[0].fileName || "slide.jpg", mime: r.assets[0].mimeType || "image/jpeg" };
      }
      if (!f) return;
      setBusy("attach");
      const kept = await keepTechFile(f.uri, f.name, f.mime, tag);
      setD((x) => (x ? { ...x, files: [...x.files, { ...kept, uri: f!.uri } as TechFile & { uri: string }] } : x));
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Allegato non salvato", "error");
    } finally {
      setBusy(null);
    }
  };

  // Diesel AI legge l'allegato e compila il modulo (anteprima): i dati dubbi vengono elencati
  const readAi = async () => {
    const f = d.files[d.files.length - 1] as (TechFile & { uri?: string }) | undefined;
    if (!f) return void toast.show("Allega prima una foto o un PDF", "error");
    setBusy("ai");
    try {
      const uri = f.mime.startsWith("image/") ? photoUri(f.ref) ?? f.uri ?? f.ref : f.ref;
      const prompt = d.kind === "storica"
        ? "Questa è una vecchia slide/scheda di taratura di pompa o iniettori diesel. Estrai i dati."
        : "Questo è un documento tecnico/teorico su pompe o iniettori diesel. Riassumi e indicizza i contenuti utili.";
      const raw = await geminiGenerate([{ role: "user", parts: [{ inline_data: { mime_type: f.mime, data: await fileBase64(uri ?? "") } }, { text: `${prompt}
Rispondi SOLO con JSON: {"titolo":"","codice_pompa":"","marca":"","anno":"","categoria":"Pompe|Iniettori|Tarature e tabelle|Slide storiche","valori":"righe 'grandezza: valore unità'","testo":"testo/indice dei contenuti utili (max 3000 caratteri)","dubbi":["dati illeggibili o incerti"]}` }] }], "Estrai dati tecnici diesel. Non inventare: se un valore non è leggibile mettilo in 'dubbi'.");
      const j = JSON.parse(raw.replace(/^[\s\S]*?\{/, "{").replace(/\}[^}]*$/, "}")) as Record<string, unknown>;
      const c = String(j.categoria ?? "");
      setD((x) => x ? {
        ...x, title: x.title || String(j.titolo ?? ""), pump_code: x.pump_code || String(j.codice_pompa ?? ""), brand: x.brand || String(j.marca ?? ""), year: x.year || String(j.anno ?? ""),
        category: (TECH_CATEGORIES as readonly string[]).includes(c) ? (c as TechDoc["category"]) : x.category, values: [x.values, String(j.valori ?? "")].filter(Boolean).join("\n"), text: [x.text, String(j.testo ?? "")].filter(Boolean).join("\n").slice(0, 8000),
      } : x);
      setDoubts(((j.dubbi as unknown[]) ?? []).map(String).filter(Boolean));
      toast.show("Dati letti: controlla e conferma", "info");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Lettura non riuscita", "error");
    } finally {
      setBusy(null);
    }
  };

  const saveIt = async () => {
    setBusy("save");
    try {
      await saveTech({ ...d, files: d.files.map(({ ref, name, mime }) => ({ ref, name, mime })) });
      await qc.invalidateQueries({ queryKey: ["techdocs"] });
      toast.show("Scheda salvata");
      onClose();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Non salvata", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: colors.surface, paddingTop: insets.top }]} testID="tech-editor">
        <View style={styles.topBar}>
          <Button label="Chiudi" icon="close" variant="ghost" size="sm" onPress={onClose} testID="tech-close" />
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.h}>{d.kind === "storica" ? "Taratura storica" : "Documento tecnico"}</Text>
          <ChipRow>
            {TECH_CATEGORIES.map((c) => <Chip key={c} label={c} selected={d.category === c} onPress={() => set({ category: c })} testID={`tech-edit-cat-${c}`} />)}
          </ChipRow>
          <Input label="Titolo" value={d.title ?? ""} onChangeText={(v) => set({ title: v })} testID="tech-title" />
          <View style={styles.row}>
            <View style={{ flex: 1 }}><Input label="Codice pompa / iniettore" value={d.pump_code ?? ""} onChangeText={(v) => set({ pump_code: v })} autoCapitalize="characters" testID="tech-code" /></View>
            <View style={{ width: 110 }}><Input label="Anno" value={d.year ?? ""} onChangeText={(v) => set({ year: v })} keyboardType="number-pad" testID="tech-year" /></View>
          </View>
          <Input label="Marca" value={d.brand ?? ""} onChangeText={(v) => set({ brand: v })} testID="tech-brand" />
          <Input label="Valori di taratura" value={d.values ?? ""} onChangeText={(v) => set({ values: v })} multiline testID="tech-values" />
          <Input label="Testo / indice per Diesel AI" value={d.text ?? ""} onChangeText={(v) => set({ text: v })} multiline testID="tech-text" />
          <Input label="Note" value={d.notes ?? ""} onChangeText={(v) => set({ notes: v })} multiline testID="tech-notes" />
          <Text style={styles.sub}>Allegati ({d.files.length})</Text>
          <View style={styles.row}>
            {d.files.map((f) => f.mime.startsWith("image/") ? <Image key={f.ref} source={{ uri: photoUri(f.ref) ?? undefined }} style={styles.thumb} contentFit="cover" /> : <Badge key={f.ref} label={f.name} tone="info" />)}
          </View>
          <View style={styles.row}>
            <Button label="Foto" icon="camera-outline" size="sm" variant="secondary" onPress={() => void attach("camera")} loading={busy === "attach"} testID="tech-camera" />
            <Button label="Galleria" icon="image-outline" size="sm" variant="secondary" onPress={() => void attach("gallery")} testID="tech-gallery" />
            <Button label="PDF / file" icon="file-document-outline" size="sm" variant="secondary" onPress={() => void attach("file")} testID="tech-file" />
          </View>
          <Button label="Leggi con Diesel AI" icon="robot-outline" variant="secondary" onPress={readAi} loading={busy === "ai"} disabled={!d.files.length} testID="tech-ai" />
          {doubts.length ? (
            <View style={[styles.doubt, { borderColor: colors.warning }]} testID="tech-doubts">
              <Text style={[styles.sub, { color: colors.warning, fontWeight: "700" }]}>Da verificare:</Text>
              {doubts.map((x) => <Text key={x} style={styles.sub}>• {x}</Text>)}
            </View>
          ) : null}
          <View style={styles.row}>
            {d.id ? <Button label={confirmDel ? "Sicuro? Elimina" : "Elimina"} variant="danger" size="sm" onPress={async () => { if (!confirmDel) return setConfirmDel(true); await deleteTech(d.id!); await qc.invalidateQueries({ queryKey: ["techdocs"] }); setConfirmDel(false); onClose(); }} testID="tech-delete" /> : null}
            <Button label="Annulla" variant="ghost" onPress={onClose} style={{ flex: 1 }} testID="tech-cancel" />
            <Button label="Conferma e salva" icon="check" onPress={saveIt} loading={busy === "save"} style={{ flex: 1 }} testID="tech-save" />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  searchWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  thumb: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: c.surfaceTertiary },
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  h: { color: c.onSurface, fontSize: fontSizes.xl, fontWeight: "700", marginTop: spacing.lg },
  sheet: { flex: 1 },
  topBar: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: spacing.md },
  doubt: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
}));
