// EOBD: ricerca e analisi dei codici errore centralina (DTC) delle auto.
// Auto scelta dalla banca dati del telefono, significato dei codici comuni senza internet, analisi con Diesel AI (Gemini: chiave e modello delle Impostazioni).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { speakText, stopSpeaking } from "@/src/lib/ai-advice";
import { fmtDate } from "@/src/lib/format";
import { fileBase64, geminiGenerate, geminiModel, listGeminiModels } from "@/src/lib/gemini";
import { aiStyleNote } from "@/src/lib/lab";
import { KeepAwake } from "@/src/components/keep-awake";
import { setPrefs, usePrefs } from "@/src/lib/prefs";
import { addCar, carCatalog, deleteCar, deleteEobdRecord, dtcInfo, listEobdHistory, listMyCars, parseCodes, saveEobdRecord, type EobdRecord } from "@/src/local/cars";
import { safeBack } from "@/src/navigation";
import { PhotoSource, type PickedFile } from "@/src/components/photo-source";
import { AiMarkdown } from "@/src/components/ai-markdown";
import { Badge, Button, Card, Chip, Header, IconButton, Input, MaterialCommunityIcons, SectionTitle, SelectSheet } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

const SYSTEM =
  "Sei Diesel AI, diagnosta di un'officina italiana specializzata in iniezione diesel. Ricevi auto, codici errore EOBD/DTC e sintomi. " +
  "Rispondi in italiano, pratico e ordinato, senza saluti né premesse, con questi titoli: **Significato dei codici**, **Cause probabili** (dalla più alla meno probabile per QUESTA auto e motore), " +
  "**Controlli da fare** (passaggi numerati, con valori di riferimento solo se ne sei certo), **Ricambi che possono servire**, **Attenzione** (rischi se si continua a circolare). " +
  "Se i codici sono collegati tra loro indica quale è la causa e quale la conseguenza. Non inventare: se un codice è specifico del costruttore e non lo conosci con certezza, dillo.";

// lettura della foto dello strumento di diagnosi: solo ciò che si legge, in JSON
const PHOTO_SYSTEM =
  "Ricevi la foto dello schermo di uno strumento di diagnosi auto (o di un foglio con codici errore). Leggi SOLO quello che è scritto, senza interpretare né inventare. " +
  'Rispondi con solo JSON: {"codes":["P0087"],"vehicle":"marca modello motore se compaiono, altrimenti stringa vuota","notes":"descrizioni e stati scritti accanto ai codici (es. presente, memorizzato, intermittente), brevi, altrimenti stringa vuota"}. ' +
  "I codici hanno una lettera (P, C, B, U) e 4 caratteri. Se un carattere non si legge bene non riportare quel codice e scrivilo nelle note.";

// modelli per la diagnosi, provati su un caso reale con più codici collegati (Golf 2.0 TDI: P0087 + P2293 + P0191 + P0401)
const BEST_EOBD = "gemini-4-hydrogen";
const EOBD_BASE: { id: string; label: string; hint: string }[] = [
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", hint: "Il più intelligente: collega i codici tra loro e tiene conto dei sintomi e dei lavori appena fatti. Circa 25 secondi." },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", hint: "Molto completo sui difetti tipici del motore. Circa 30 secondi." },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash", hint: "Buon equilibrio: analisi completa in circa 15 secondi." },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", hint: "Il più veloce (3 secondi): va bene per un solo codice." },
  { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro", hint: "Molto preciso, ma risponde solo con chiavi a pagamento." },
];
// risposta non arrivata per colpa del modello (limite, modello non disponibile): si riprova con quello di Diesel AI
const modelProblem = (e: unknown) => !/^(Manca la chiave|Senza internet)/.test(e instanceof Error ? e.message : "");

export default function EobdRoute() {
  return (
    <Protected>
      <Eobd />
    </Protected>
  );
}

function Eobd() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const { aiVoice, eobdModel } = usePrefs();
  const model_ = eobdModel || geminiModel(); // modello per l'EOBD: scelto qui, altrimenti quello di Diesel AI
  const [modelOpen, setModelOpen] = useState(false);
  // altri modelli disponibili con la chiave dell'utente (elenco di Google, letto quando si apre la scelta)
  const moreQ = useQuery({ queryKey: ["gemini-models"], queryFn: listGeminiModels, enabled: modelOpen, staleTime: 3600_000 });
  const EOBD_MODELS = [...EOBD_BASE, ...(moreQ.data ?? []).filter((m) => !EOBD_BASE.some((b) => b.id === m.id)).map((m) => ({ ...m, hint: "Disponibile con la tua chiave (non ancora provato sull'EOBD)." }))];
  const modelInfo = EOBD_MODELS.find((m) => m.id === model_);
  const [usedModel, setUsedModel] = useState<string | null>(null);
  const [brand, setBrand] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [picker, setPicker] = useState<"brand" | "model" | null>(null);
  const [year, setYear] = useState("");
  const [engine, setEngine] = useState("");
  const [codesText, setCodesText] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newCar, setNewCar] = useState({ brand: "", model: "", engine: "", notes: "" });
  const [photoOpen, setPhotoOpen] = useState(false);
  useEffect(() => () => void stopSpeaking(), []);

  // foto dello strumento -> codici aggiunti al campo (quelli già scritti restano)
  const readPhoto = useMutation({
    mutationFn: async (f: PickedFile) => {
      const data = await fileBase64(f.uri);
      const raw = await geminiGenerate([{ role: "user", parts: [{ inline_data: { mime_type: f.mimeType || "image/jpeg", data } }, { text: "Leggi i codici errore di questa foto." }] }], PHOTO_SYSTEM); // lettura foto: modello rapido di Diesel AI
      const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
      let out: { codes?: unknown; vehicle?: unknown; notes?: unknown };
      try {
        out = JSON.parse(json);
      } catch {
        throw new Error("Non sono riuscito a leggere la foto: riprova più da vicino e senza riflessi");
      }
      return { codes: parseCodes((Array.isArray(out.codes) ? out.codes : []).join(" ")), vehicle: String(out.vehicle ?? "").trim(), notes: String(out.notes ?? "").trim() };
    },
    onSuccess: (r) => {
      if (!r.codes.length) return toast.show("Nella foto non ho trovato codici errore leggibili", "error");
      const fresh = r.codes.filter((c) => !codes.includes(c));
      setCodesText([...codes, ...fresh].join(", "));
      const extra = [r.vehicle ? `Strumento: ${r.vehicle}` : "", r.notes].filter(Boolean).join(" · ");
      if (extra) setSymptoms((s0) => (s0.trim() ? `${s0.trim()}\n${extra}` : extra));
      setPhotoOpen(false);
      toast.show(`Letti ${r.codes.length} codici dalla foto: controllali prima di analizzare`);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Lettura non riuscita", "error"),
  });

  const catQ = useQuery({ queryKey: ["car-catalog"], queryFn: carCatalog });
  const mineQ = useQuery({ queryKey: ["my-cars"], queryFn: listMyCars });
  const histQ = useQuery({ queryKey: ["eobd-history"], queryFn: listEobdHistory });
  const models = brand && catQ.data ? catQ.data.models(brand) : [];
  const codes = parseCodes(codesText);
  const car = [brand, model, year.trim(), engine.trim()].filter(Boolean).join(" ");

  const pickModel = (m: string) => {
    setModel(m);
    const e = models.find((x) => x.model === m);
    if (e?.engine && !engine) setEngine(e.engine);
  };

  const analyze = useMutation({
    mutationFn: async () => {
      if (!codes.length && !symptoms.trim()) throw new Error("Scrivi almeno un codice errore o un sintomo");
      const note = models.find((x) => x.model === model)?.notes;
      const text = [
        `AUTO: ${car || "non indicata"}`,
        note ? `NOTE DELL'OFFICINA SU QUESTA AUTO: ${note}` : "",
        `CODICI ERRORE: ${codes.length ? codes.map((c) => `${c}${dtcInfo(c).known ? ` (${dtcInfo(c).text})` : ""}`).join("; ") : "nessuno"}`,
        `SINTOMI: ${symptoms.trim() || "non indicati"}`,
      ].filter(Boolean).join("\n");
      let used = model_;
      let r: string;
      try {
        r = await geminiGenerate([{ role: "user", parts: [{ text }] }], SYSTEM + aiStyleNote(), undefined, model_);
      } catch (e) {
        if (model_ === geminiModel() || !modelProblem(e)) throw e;
        used = geminiModel();
        r = await geminiGenerate([{ role: "user", parts: [{ text }] }], SYSTEM + aiStyleNote());
        toast.show(`${modelInfo?.label ?? model_} non ha risposto con la tua chiave: ho usato ${used.replace(/^gemini-/, "Gemini ")}`, "error");
      }
      setUsedModel(used);
      await saveEobdRecord({ car, codes, symptoms: symptoms.trim(), answer: r, model: used });
      return r;
    },
    onSuccess: (r) => {
      setAnswer(r);
      qc.invalidateQueries({ queryKey: ["eobd-history"] });
      if (aiVoice) speakText(r);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Diesel AI non disponibile", "error"),
  });

  const saveCar = useMutation({
    mutationFn: () => addCar(newCar),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ["car-catalog"] });
      qc.invalidateQueries({ queryKey: ["my-cars"] });
      setBrand(c.brand);
      setModel(c.model);
      if (c.engine) setEngine(c.engine);
      setAdding(false);
      setNewCar({ brand: "", model: "", engine: "", notes: "" });
      toast.show("Auto aggiunta alla banca dati del telefono");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });
  const removeCar = async (id: string) => {
    await deleteCar(id);
    qc.invalidateQueries({ queryKey: ["car-catalog"] });
    qc.invalidateQueries({ queryKey: ["my-cars"] });
  };
  const open = (r: EobdRecord) => {
    setCodesText(r.codes.join(", "));
    setSymptoms(r.symptoms);
    setAnswer(r.answer);
    setUsedModel(r.model || null);
  };

  return (
    <View style={styles.screen} testID="eobd-screen">
      <KeepAwake />
      <Header title="EOBD" subtitle="Codici errore centralina" onBack={() => safeBack(router)} />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 60 }} bottomOffset={40} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: spacing.sm }}>
          <View style={styles.row}>
            <MaterialCommunityIcons name="engine" size={26} color={colors.warning} />
            <Text style={[styles.title, { flex: 1 }]}>Auto</Text>
            <Text style={styles.sub} testID="eobd-catalog-count">{catQ.data ? `${catQ.data.brands.length} marche · ${catQ.data.total} modelli` : ""}</Text>
          </View>
          <View style={styles.row}>
            <Pressable style={styles.select} onPress={() => setPicker("brand")} testID="eobd-brand">
              <Text style={[styles.selectText, !brand && { color: colors.muted }]} numberOfLines={1}>{brand ?? "Marca"}</Text>
              <MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} />
            </Pressable>
            <Pressable style={[styles.select, !brand && { opacity: 0.5 }]} disabled={!brand} onPress={() => setPicker("model")} testID="eobd-model">
              <Text style={[styles.selectText, !model && { color: colors.muted }]} numberOfLines={1}>{model ?? "Modello"}</Text>
              <MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} />
            </Pressable>
          </View>
          <View style={styles.row}>
            <Input value={year} onChangeText={setYear} placeholder="Anno" keyboardType="number-pad" style={{ width: 96 }} testID="eobd-year" />
            <Input value={engine} onChangeText={setEngine} placeholder="Motore (es. 1.3 Multijet 75 CV)" style={{ flex: 1 }} testID="eobd-engine" />
          </View>
          {adding ? (
            <View style={{ gap: spacing.sm }} testID="eobd-add-form">
              <View style={styles.row}>
                <Input value={newCar.brand} onChangeText={(v) => setNewCar({ ...newCar, brand: v })} placeholder="Marca" style={{ flex: 1 }} testID="eobd-add-brand" />
                <Input value={newCar.model} onChangeText={(v) => setNewCar({ ...newCar, model: v })} placeholder="Modello" style={{ flex: 1 }} testID="eobd-add-model" />
              </View>
              <Input value={newCar.engine} onChangeText={(v) => setNewCar({ ...newCar, engine: v })} placeholder="Motore / codice motore (facoltativo)" testID="eobd-add-engine" />
              <Input value={newCar.notes} onChangeText={(v) => setNewCar({ ...newCar, notes: v })} placeholder="Note dell'officina (difetti tipici, impianto…)" multiline testID="eobd-add-notes" />
              <View style={styles.row}>
                <Button label="Annulla" variant="ghost" size="sm" onPress={() => setAdding(false)} style={{ flex: 1 }} testID="eobd-add-cancel" />
                <Button label="Salva auto" icon="check" size="sm" loading={saveCar.isPending} onPress={() => saveCar.mutate()} style={{ flex: 1 }} testID="eobd-add-save" />
              </View>
            </View>
          ) : (
            <Button label="Aggiungi auto alla banca dati" icon="plus" variant="secondary" size="sm" onPress={() => { setNewCar({ brand: brand ?? "", model: "", engine: "", notes: "" }); setAdding(true); }} testID="eobd-add-car" />
          )}
        </Card>

        <Card style={{ gap: spacing.sm }} testID="eobd-model-card">
          <Pressable style={styles.row} onPress={() => setModelOpen((o) => !o)} testID="eobd-model-toggle">
            <MaterialCommunityIcons name="brain" size={22} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.body} testID="eobd-model-current">{modelInfo?.label ?? model_.replace(/^gemini-/, "Gemini ")}</Text>
              <Text style={styles.sub}>{modelInfo?.hint ?? "modello personalizzato di Diesel AI"}</Text>
            </View>
            {model_ === BEST_EOBD ? <Badge label="Consigliato" tone="success" /> : <Badge label="Cambia" tone="neutral" />}
            <MaterialCommunityIcons name={modelOpen ? "chevron-up" : "chevron-down"} size={20} color={colors.muted} />
          </Pressable>
          {modelOpen ? (
            <View style={{ gap: spacing.sm }}>
              {EOBD_MODELS.map((m) => (
                <Pressable key={m.id} onPress={() => { void setPrefs({ eobdModel: m.id }); setModelOpen(false); }} style={[styles.modelRow, m.id === model_ && { borderColor: colors.brandPrimary }]} testID={`eobd-model-${m.id}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.body}>{m.label}</Text>
                    <Text style={styles.sub}>{m.hint}</Text>
                  </View>
                  {m.id === BEST_EOBD ? <Badge label="Consigliato" tone="success" /> : null}
                </Pressable>
              ))}
              {eobdModel ? <Chip label={`Usa quello di Diesel AI (${geminiModel().replace(/^gemini-/, "")})`} selected={false} onPress={() => { void setPrefs({ eobdModel: "" }); setModelOpen(false); }} testID="eobd-model-default" /> : null}
              <Text style={styles.sub}>La scelta vale solo per l&apos;EOBD; la foto dello strumento usa sempre il modello rapido di Diesel AI. Se un modello non risponde con la tua chiave, l&apos;analisi passa da sola a quello di Diesel AI.</Text>
            </View>
          ) : null}
        </Card>

        <Card style={{ gap: spacing.sm }}>
          <Text style={styles.title}>Codici errore e sintomi</Text>
          <View style={styles.row}>
            <Input value={codesText} onChangeText={setCodesText} placeholder="Es. P0087, P0401, U0100" autoCapitalize="characters" autoCorrect={false} style={{ flex: 1 }} testID="eobd-codes" />
            <IconButton icon={photoOpen ? "close" : "camera-outline"} tone="brand" onPress={() => setPhotoOpen((o) => !o)} testID="eobd-photo-toggle" />
          </View>
          {photoOpen ? (
            <View style={styles.photoBox} testID="eobd-photo-box">
              <Text style={styles.sub}>Fotografa lo schermo dello strumento di diagnosi: Diesel AI legge i codici e li scrive qui sopra.</Text>
              {readPhoto.isPending ? <Button label="Leggo la foto…" loading onPress={() => {}} testID="eobd-photo-busy" /> : <PhotoSource onPick={(f) => readPhoto.mutate(f)} reason="Fotografa lo strumento di diagnosi per leggere i codici errore" prefix="eobd-photo" />}
            </View>
          ) : null}
          {codes.map((c) => {
            const i = dtcInfo(c);
            return (
              <View key={c} style={styles.code} testID={`eobd-code-${c}`}>
                <Badge label={c} tone={i.known ? "warning" : "neutral"} />
                <Text style={[styles.body, { flex: 1 }]}>{i.text}</Text>
              </View>
            );
          })}
          <Input value={symptoms} onChangeText={setSymptoms} placeholder="Sintomi (es. non parte a caldo, spia motore accesa, fumo nero)" multiline testID="eobd-symptoms" />
          <Button label="Analizza con Diesel AI" icon="robot-outline" onPress={() => analyze.mutate()} loading={analyze.isPending} testID="eobd-analyze" />
          <Text style={styles.sub}>Il significato dei codici comuni si legge anche senza internet; l&apos;analisi completa usa Gemini.</Text>
        </Card>

        {answer ? (
          <Card style={{ gap: spacing.sm }} testID="eobd-answer">
            <View style={styles.row}>
              <Text style={[styles.title, { flex: 1 }]} testID="eobd-answer-title">Analisi{usedModel ? ` · ${usedModel.replace(/^gemini-/, "Gemini ")}` : ""}</Text>
              <IconButton icon="volume-high" onPress={() => speakText(answer)} testID="eobd-speak" />
              <IconButton icon="close" onPress={() => { stopSpeaking(); setAnswer(null); }} testID="eobd-answer-close" />
            </View>
            <AiMarkdown text={answer} />
          </Card>
        ) : null}

        {(mineQ.data ?? []).length ? (
          <>
            <SectionTitle>Auto aggiunte da te ({mineQ.data!.length})</SectionTitle>
            {mineQ.data!.map((c) => (
              <Card key={c.id}>
                <View style={styles.row}>
                  <Pressable style={{ flex: 1 }} onPress={() => { setBrand(c.brand); setModel(c.model); setEngine(c.engine); }} testID={`eobd-mycar-${c.id}`}>
                    <Text style={styles.body}>{c.brand} {c.model}</Text>
                    {c.engine || c.notes ? <Text style={styles.sub} numberOfLines={2}>{[c.engine, c.notes].filter(Boolean).join(" · ")}</Text> : null}
                  </Pressable>
                  <IconButton icon="delete-outline" onPress={() => void removeCar(c.id)} testID={`eobd-mycar-del-${c.id}`} />
                </View>
              </Card>
            ))}
          </>
        ) : null}

        {(histQ.data ?? []).length ? (
          <>
            <SectionTitle>Analisi salvate ({histQ.data!.length})</SectionTitle>
            {histQ.data!.slice(0, 30).map((r) => (
              <Card key={r.id}>
                <View style={styles.row}>
                  <Pressable style={{ flex: 1 }} onPress={() => open(r)} testID={`eobd-history-${r.id}`}>
                    <Text style={styles.body}>{r.codes.join(", ") || "Solo sintomi"}</Text>
                    <Text style={styles.sub} numberOfLines={1}>{fmtDate(r.date.slice(0, 10))} · {r.car || "Auto non indicata"}</Text>
                  </Pressable>
                  <IconButton icon="delete-outline" onPress={() => void deleteEobdRecord(r.id).then(() => qc.invalidateQueries({ queryKey: ["eobd-history"] }))} testID={`eobd-history-del-${r.id}`} />
                </View>
              </Card>
            ))}
          </>
        ) : null}
      </KeyboardAwareScrollView>

      <SelectSheet visible={picker === "brand"} title="Marca" options={(catQ.data?.brands ?? []).map((b) => ({ value: b, label: b }))} value={brand} onSelect={(v) => { setBrand(v); setModel(null); }} onClose={() => setPicker(null)} searchable searchPlaceholder="Cerca marca…" testID="eobd-brand-picker" />
      <SelectSheet visible={picker === "model"} title={brand ?? "Modello"} options={models.map((m) => ({ value: m.model, label: m.model, sub: m.mine ? ["Aggiunta da te", m.engine].filter(Boolean).join(" · ") : undefined }))} value={model} onSelect={pickModel} onClose={() => setPicker(null)} searchable searchPlaceholder="Cerca modello…" testID="eobd-model-picker" />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  body: { color: c.onSurface, fontSize: fontSizes.base },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  select: { flex: 1, height: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceTertiary },
  selectText: { color: c.onSurface, fontSize: fontSizes.base, flex: 1 },
  photoBox: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceTertiary },
  modelRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceTertiary },
  code: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
}));
