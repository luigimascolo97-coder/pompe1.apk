// Trasferimento dati: un unico file con tutti i dati (server + dati del telefono) da condividere e importare su un altro dispositivo.

import * as DocumentPicker from "expo-document-picker";
import * as FS from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Platform, Text, View } from "react-native";

import { api, ApiError } from "@/src/lib/api";
import { storage } from "@/src/utils/storage";
import { exportPhotoFiles, importPhotoFiles, PHOTO_KEYS, resetPhotoCache } from "@/src/local/photos";
import { restoreServerDumpLocally } from "@/src/local/restore";
import { Button, Card, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

const WH = "local_warehouse_db_v1";
// dati che vivono solo sul telefono (foto comprese: i file viaggiano dentro il backup)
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

  const doExport = async () => {
    setBusy("export");
    try {
      let server: BackupFile["server"] = null;
      try {
        server = await api.get<Record<string, unknown[]>>("/api/backup/export");
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 0)) throw e;
        toast.show("Senza rete: salvo solo i dati del telefono", "error");
      }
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
      const r = await DocumentPicker.getDocumentAsync({ type: ["application/json", "*/*"], copyToCacheDirectory: true, multiple: false });
      if (r.canceled || !r.assets?.[0]) return;
      const uri = r.assets[0].uri;
      const text = Platform.OS === "web" ? await (await fetch(uri)).text() : await FS.readAsStringAsync(uri);
      const data = JSON.parse(text) as BackupFile;
      if (data?.app !== "dieseltech" || !data.local) throw new Error("Questo non è un file di backup dell'officina");
      setFile(data);
      setWord("");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "File non leggibile", "error");
    }
  };

  const doImport = async () => {
    if (!file) return;
    setBusy("import");
    try {
      let note = "";
      if (file.server) {
        try {
          await api.post("/api/backup/import", { confirm: word, data: file.server });
          // dopo il ripristino sul server il magazzino del telefono si ricopia da lì alla prossima apertura
        } catch (e) {
          if (!(e instanceof ApiError && e.status === 0)) throw e;
          // senza rete o senza server: tutto nella memoria del telefono
          const n = await restoreServerDumpLocally(file.server);
          note = ` (sul telefono: ${n.ricambi} ricambi, ${n.clienti} clienti, ${n.lavori} lavori)`;
        }
      }
      const local = { ...file.local };
      mapRefs(local, await importPhotoFiles(file.photo_files ?? {})); // foto nella cartella permanente di questo telefono
      for (const [k, v] of Object.entries(local)) await storage.setItem(k, v as never);
      resetPhotoCache();
      setFile(null);
      toast.show(`Dati importati${note}: chiudi e riapri l'app per vederli tutti`);
      if (Platform.OS === "web") setTimeout(() => window.location.reload(), 1500);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Importazione non riuscita", "error");
    } finally {
      setBusy(null);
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
      <Button label="Importa da file" icon="file-import-outline" variant="secondary" onPress={pick} testID="transfer-pick" />
      {file ? (
        <View style={{ gap: spacing.sm }} testID="transfer-confirm">
          <Text style={[styles.sub, { color: colors.error }]}>
            File del {new Date(file.created_at).toLocaleString("it-IT")}: {count} record dell&apos;officina, {Object.keys(file.photo_files ?? {}).length} foto. I dati attuali verranno SOSTITUITI (con rete salvo prima un backup di sicurezza sul server; senza rete i dati vanno solo su questo telefono). Scrivi RIPRISTINA per confermare.
          </Text>
          <Input value={word} onChangeText={setWord} autoCapitalize="characters" placeholder="RIPRISTINA" testID="transfer-word" />
          <View style={styles.row}>
            <Button label="Annulla" variant="ghost" onPress={() => setFile(null)} style={{ flex: 1 }} testID="transfer-cancel" />
            <Button label="Importa" variant="danger" disabled={file.server ? word.trim().toUpperCase() !== "RIPRISTINA" : false} loading={busy === "import"} onPress={doImport} style={{ flex: 1 }} testID="transfer-import" />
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
}));
