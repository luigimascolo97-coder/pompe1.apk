// Trasferimento dati: un unico file con tutti i dati (server + dati del telefono) da condividere e importare su un altro dispositivo.

import * as DocumentPicker from "expo-document-picker";
import * as FS from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Platform, Text, View } from "react-native";

import { queryClient } from "@/src/query-client";
import { storage } from "@/src/utils/storage";
import { exportPhotoFiles, importPhotoFiles, PHOTO_KEYS, resetPhotoCache } from "@/src/local/photos";
import { localDump, restoreServerDumpLocally } from "@/src/local/restore";
import { Button, Card, Chip, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

const WH = "local_warehouse_db_v1";
// dati che vivono solo sul telefono (foto comprese: i file viaggiano dentro il backup)
// unione dei dati del telefono (foto, trattori, lavorazioni…): il file aggiunge/aggiorna, non cancella
async function mergeLocal(k: string, v: unknown): Promise<unknown> {
  const cur = (await storage.getItem(k, null as never)) as unknown;
  if (Array.isArray(cur) && Array.isArray(v)) {
    const key = (x: unknown) => (x && typeof x === "object" && "id" in x ? String((x as { id: unknown }).id) : JSON.stringify(x));
    const m = new Map((cur as unknown[]).map((x) => [key(x), x]));
    for (const x of v) m.set(key(x), x);
    return [...m.values()];
  }
  if (cur && v && typeof cur === "object" && typeof v === "object" && !Array.isArray(cur)) return { ...(cur as object), ...(v as object) };
  return v ?? cur;
}

const LOCAL_KEYS = [...PHOTO_KEYS, "labor_types_v1", "tractors_v1", "field_restock_v1", "field_draft_v1", "local_warehouse_on", ...["parts", "moves", "load_items", "prices", "vans", "imported_at"].map((k) => `${WH}:${k}`)];

interface BackupFile {
  app: "dieseltech";
  version: 1;
  created_at: string;
  server: Record<string, unknown[]> | null;
  local: Record<string, unknown>;
  photo_files?: Record<string, string>; // nome file -> contenuto (base64)
}

// tutti i riferimenti a foto salvati (prodotti, interventi, bozza)
function photoRefs(local: Record<string, unknown>): string[] {
  const parts = Object.values((local.part_photos_v1 as Record<string, string>) ?? {});
  const jobs = Object.values((local.job_photos_v1 as Record<string, string[]>) ?? {}).flat();
  const draft = ((local.field_draft_v1 as { photos?: string[] } | null)?.photos) ?? [];
  return [...parts, ...jobs, ...draft].filter((x) => typeof x === "string");
}

function mapRefs(local: Record<string, unknown>, fn: (r: string) => string) {
  const pm = local.part_photos_v1 as Record<string, string> | undefined;
  if (pm) local.part_photos_v1 = Object.fromEntries(Object.entries(pm).map(([k, v]) => [k, fn(v)]));
  const jm = local.job_photos_v1 as Record<string, string[]> | undefined;
  if (jm) local.job_photos_v1 = Object.fromEntries(Object.entries(jm).map(([k, v]) => [k, (v ?? []).map(fn)]));
  const dr = local.field_draft_v1 as { photos?: string[] } | null | undefined;
  if (dr?.photos) local.field_draft_v1 = { ...dr, photos: dr.photos.map(fn) };
}

async function readLocal(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const k of LOCAL_KEYS) {
    const v = await storage.getItem(k, null as never);
    if (v !== null && v !== undefined) out[k] = v;
  }
  return out;
}

async function writeFile(name: string, text: string) {
  if (Platform.OS === "web") {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  const uri = `${FS.cacheDirectory}${name}`;
  await FS.writeAsStringAsync(uri, text);
  if (!(await Sharing.isAvailableAsync())) throw new Error("Condivisione non disponibile su questo dispositivo");
  await Sharing.shareAsync(uri, { mimeType: "application/json", dialogTitle: "Invia il backup (WhatsApp, Drive, email…)" });
}

export function DataTransfer() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState<"export" | "import" | null>(null);
  const [file, setFile] = useState<BackupFile | null>(null);
  const [word, setWord] = useState("");
  const [mode, setMode] = useState<"unisci" | "sostituisci">("unisci");
  const [more, setMore] = useState<BackupFile[]>([]); // altri file da unire insieme

  const doExport = async () => {
    setBusy("export");
    try {
      // offline-first: il file contiene i dati di QUESTO telefono (magazzino, clienti, lavori, fornitori, gasolio…)
      const server: BackupFile["server"] = await localDump();
      const local = await readLocal();
      const photo_files = await exportPhotoFiles(photoRefs(local));
      const data: BackupFile = { app: "dieseltech", version: 1, created_at: new Date().toISOString(), server, local, photo_files };
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      await writeFile(`backup-officina-${stamp}.json`, JSON.stringify(data));
      const n = Object.keys(photo_files).length + photoRefs(local).filter((r) => r.startsWith("data:")).length;
      toast.show(`File di backup pronto${n ? ` (con ${n} foto)` : ""}`);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Esportazione non riuscita", "error");
    } finally {
      setBusy(null);
    }
  };

  const pick = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ["application/json", "*/*"], copyToCacheDirectory: true, multiple: true });
      if (r.canceled || !r.assets?.[0]) return;
      // anche più file insieme (es. JSON di telefono e tablet): vengono uniti uno dopo l'altro
      const list: BackupFile[] = [];
      for (const a of r.assets) {
        const text = Platform.OS === "web" ? await (await fetch(a.uri)).text() : await FS.readAsStringAsync(a.uri);
        const data = JSON.parse(text) as BackupFile;
        if (data?.app !== "dieseltech" || !data.local) throw new Error(`${a.name ?? "File"}: non è un file di backup dell'officina`);
        list.push(data);
      }
      list.sort((a, b) => a.created_at.localeCompare(b.created_at)); // dal più vecchio al più recente
      setFile(list[list.length - 1]);
      setMore(list.slice(0, -1));
      if (list.length > 1) setMode("unisci");
      setWord("");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "File non leggibile", "error");
    }
  };

  const doImport = async () => {
    if (!file) return;
    setBusy("import");
    try {
      const merge = mode === "unisci";
      const totals = { nuovi_ricambi: 0, nuovi_lavori: 0, tenuti: 0 };
      let note = "";
      for (const f of merge ? [...more, file] : [file]) {
        const r = await applyOne(f, merge);
        if (r) {
          totals.nuovi_ricambi += r.nuovi_ricambi;
          totals.nuovi_lavori += r.nuovi_lavori;
          totals.tenuti += r.piu_recenti_tenuti;
          note = merge ? ` · ${totals.nuovi_ricambi} ricambi nuovi, ${totals.nuovi_lavori} lavori nuovi, ${totals.tenuti} voci più recenti del telefono tenute, nessun doppione` : ` · ${r.ricambi} ricambi, ${r.clienti} clienti, ${r.lavori} lavori`;
        }
      }
      resetPhotoCache();
      setFile(null);
      setMore([]);
      toast.show(`${merge ? `Dati uniti${more.length ? ` (${more.length + 1} file)` : ""}` : "Dati sostituiti"}${note}`);
      void queryClient.invalidateQueries();
      if (Platform.OS === "web") setTimeout(() => window.location.reload(), 2500);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Importazione non riuscita", "error");
    } finally {
      setBusy(null);
    }
  };

  // applica un file: dati dell'officina + dati del telefono + foto
  const applyOne = async (file: BackupFile, merge: boolean) => {
    {
      let n: Awaited<ReturnType<typeof restoreServerDumpLocally>> | null = null;
      if (file.server) {
        // sempre sul telefono (offline-first): niente server
        n = await restoreServerDumpLocally(file.server, merge);
      }
      const local = { ...file.local };
      mapRefs(local, await importPhotoFiles(file.photo_files ?? {})); // foto nella cartella permanente di questo telefono
      for (const [k, v] of Object.entries(local)) {
        // il magazzino del file è già stato unito sopra (con i dati del server): non lo riscrivo, eviterei doppioni
        if (file.server && k.startsWith(`${WH}:`)) continue;
        await storage.setItem(k, (merge ? await mergeLocal(k, v) : v) as never);
      }
      return n;
    }
  };

  const count = file?.server ? Object.values(file.server).reduce((a, v) => a + v.length, 0) : 0;
  return (
    <Card style={{ gap: spacing.sm }} testID="data-transfer">
      <View style={styles.row}>
        <MaterialCommunityIcons name="cellphone-arrow-down" size={28} color={colors.brandPrimary} />
        <Text style={styles.title}>Trasferimento dati</Text>
      </View>
      <Text style={styles.sub}>
        Un solo file con clienti, lavori (anche in sospeso), magazzino e furgone, fatture, spese, cassa, trattori, lista &quot;da rimettere nel furgone&quot; e foto di prodotti e interventi. Mandalo con WhatsApp, Drive o email e importalo sull&apos;altro telefono o tablet: le foto vengono rimesse nella sua memoria permanente.
      </Text>
      <Button label="Esporta tutti i dati" icon="export-variant" onPress={doExport} loading={busy === "export"} testID="transfer-export" />
      <Button label="Importa / unisci file JSON" icon="file-import-outline" variant="secondary" onPress={pick} testID="transfer-pick" />
      <View style={styles.sync} testID="device-sync">
        <Text style={styles.syncTitle}>Allinea dispositivi (quando serve)</Text>
        <Text style={styles.sub}>
          1. Sul telefono: &quot;Esporta tutti i dati&quot; e scegli Quick Share (Condivisione nelle vicinanze): passa via Wi-Fi in pochi secondi, senza internet.{"\n"}2. Sul tablet: &quot;Importa / unisci file JSON&quot;, scegli il file ricevuto (anche più file insieme) e premi &quot;Conferma e unisci/aggiorna&quot;.{"\n"}Vince sempre la modifica più recente, senza doppioni.
        </Text>
      </View>
      {file ? (
        <View style={{ gap: spacing.sm }} testID="transfer-confirm">
          <Text style={styles.sub}>
            {more.length ? `${more.length + 1} file da unire, il più recente ` : "File "}del {new Date(file.created_at).toLocaleString("it-IT")}: {count} record dell&apos;officina, {Object.keys(file.photo_files ?? {}).length} foto.
          </Text>
          <View style={styles.row}>
            <Chip label="Unisci (senza doppioni)" selected={mode === "unisci"} onPress={() => setMode("unisci")} testID="transfer-mode-merge" />
            <Chip label="Sostituisci tutto" selected={mode === "sostituisci"} onPress={() => setMode("sostituisci")} testID="transfer-mode-replace" />
          </View>
          {mode === "unisci" ? (
            <Text style={styles.sub}>Aggiorno le voci già presenti e aggiungo quelle nuove. Niente viene cancellato da questo telefono.</Text>
          ) : (
            <>
              <Text style={[styles.sub, { color: colors.error }]}>I dati di questo telefono verranno SOSTITUITI da quelli del file. Scrivi RIPRISTINA per confermare.</Text>
              <Input value={word} onChangeText={setWord} autoCapitalize="characters" placeholder="RIPRISTINA" testID="transfer-word" />
            </>
          )}
          <View style={styles.row}>
            <Button label="Annulla" variant="ghost" onPress={() => { setFile(null); setMore([]); }} style={{ flex: 1 }} testID="transfer-cancel" />
            <Button label={mode === "unisci" ? "Conferma e unisci/aggiorna" : "Sostituisci"} variant={mode === "unisci" ? "primary" : "danger"} disabled={mode === "sostituisci" && word.trim().toUpperCase() !== "RIPRISTINA"} loading={busy === "import"} onPress={doImport} style={{ flex: 1 }} testID="transfer-import" />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  sync: { gap: spacing.xs, padding: spacing.md, borderRadius: 12, backgroundColor: c.surfaceTertiary },
  syncTitle: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
}));
