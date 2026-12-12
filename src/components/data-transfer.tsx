// Trasferimento dati manuale: un unico file JSON con tutti i dati del telefono (foto comprese) da condividere e importare.
// Lo scambio automatico in Wi-Fi è in LanSync; entrambi usano src/local/backup.ts (stesso formato e stessa unione).

import * as DocumentPicker from "expo-document-picker";
import * as FS from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useState } from "react";

import { lab, loadLab } from "@/src/lib/lab";
import { Platform, Text, View } from "react-native";

import { queryClient } from "@/src/query-client";
import { applyBackups, buildBackup, parseBackup, previewMerge, type BackupFile, type MergePreview } from "@/src/local/backup";
import { Button, Card, Chip, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { MergePreviewBox } from "@/src/components/merge-preview";
import { LanSync } from "@/src/components/lan-sync";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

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
  await Sharing.shareAsync(uri, { mimeType: "application/json", dialogTitle: "Invia il backup (Quick Share, WhatsApp, Drive, email…)" });
}

export function mergeSummary(t: Awaited<ReturnType<typeof applyBackups>>, merge: boolean, n = 1) {
  return merge
    ? `Dati uniti${n > 1 ? ` (${n} file)` : ""} · ${t.nuovi_ricambi} ricambi nuovi, ${t.nuovi_lavori} lavori nuovi, ${t.tenuti} voci già aggiornate qui lasciate invariate`
    : `Dati sostituiti · ${t.ricambi} ricambi, ${t.clienti} clienti, ${t.lavori} lavori`;
}

export function DataTransfer() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState<"export" | "import" | "pick" | null>(null);
  const [files, setFiles] = useState<BackupFile[]>([]);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [word, setWord] = useState("");
  const [mode, setMode] = useState<"unisci" | "sostituisci">("unisci");
  const [withPhotos, setWithPhotos] = useState(() => !!lab("backupPhotos"));

  const doExport = async () => {
    setBusy("export");
    try {
      const data = await buildBackup({ photos: withPhotos });
      const stampName = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      await writeFile(`backup-officina-${withPhotos ? "completo" : "leggero"}-${stampName}.json`, JSON.stringify(data));
      const n = Object.keys(data.photo_files ?? {}).length;
      const d = Object.keys(data.doc_files ?? {}).length;
      toast.show(withPhotos ? `Backup completo pronto${n || d ? ` (${n} foto, ${d} PDF)` : ""}` : "Backup leggero pronto (senza foto)");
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
      setBusy("pick");
      const list: BackupFile[] = [];
      for (const a of r.assets) {
        const text = Platform.OS === "web" ? await (await fetch(a.uri)).text() : await FS.readAsStringAsync(a.uri);
        list.push(parseBackup(text, a.name ?? "File"));
      }
      list.sort((a, b) => a.created_at.localeCompare(b.created_at));
      setFiles(list);
      setMode("unisci");
      setWord("");
      setPreview(await previewMerge(list));
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "File non leggibile", "error");
    } finally {
      setBusy(null);
    }
  };

  const close = () => {
    setFiles([]);
    setPreview(null);
  };

  const doImport = async () => {
    if (!files.length) return;
    setBusy("import");
    try {
      const merge = mode === "unisci";
      const t = await applyBackups(files, merge);
      await loadLab(true); // impostazioni del Lab arrivate dal file
      toast.show(mergeSummary(t, merge, files.length));
      close();
      void queryClient.invalidateQueries();
      if (Platform.OS === "web") setTimeout(() => window.location.reload(), 2500);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Importazione non riuscita", "error");
    } finally {
      setBusy(null);
    }
  };

  const last = files[files.length - 1];
  return (
    <View style={{ gap: spacing.md }}>
      <LanSync />
      <Card style={{ gap: spacing.sm }} testID="data-transfer">
        <View style={styles.row}>
          <MaterialCommunityIcons name="file-sync-outline" size={26} color={colors.brandPrimary} />
          <Text style={styles.title}>File di backup (manuale)</Text>
        </View>
        <Text style={styles.sub}>
          Un solo file con clienti, lavori, magazzino Officina e furgoni (movimenti ed equivalenze compresi), flotta, fatture Aruba, Entrate/Uscite, fornitori, gasolio, olio e filtri, trattori, tarature storiche, teoria, Guasti & Soluzioni e cronologia di Diesel AI. Mandalo con Quick Share, WhatsApp, Drive o email e importalo sull&apos;altro dispositivo. Si possono unire anche più file insieme: vince sempre la modifica più recente, senza doppioni.
        </Text>
        <View style={styles.row}>
          <Chip label="Completo (con foto e PDF)" selected={withPhotos} onPress={() => setWithPhotos(true)} testID="transfer-with-photos" />
          <Chip label="Leggero (senza foto)" selected={!withPhotos} onPress={() => setWithPhotos(false)} testID="transfer-no-photos" />
        </View>
        <Button label={withPhotos ? "Esporta tutti i dati" : "Esporta dati (leggero)"} icon="export-variant" onPress={doExport} loading={busy === "export"} testID="transfer-export" />
        <Button label="Importa / unisci file JSON" icon="file-import-outline" variant="secondary" onPress={pick} loading={busy === "pick"} testID="transfer-pick" />
        {last && preview ? (
          <View style={{ gap: spacing.sm }} testID="transfer-confirm">
            <Text style={styles.sub}>
              {files.length > 1 ? `${files.length} file da unire, il più recente ` : "File "}
              {last.device ? `di "${last.device}" ` : ""}del {new Date(last.created_at).toLocaleString("it-IT")}
            </Text>
            <View style={styles.row}>
              <Chip label="Unisci (senza doppioni)" selected={mode === "unisci"} onPress={() => setMode("unisci")} testID="transfer-mode-merge" />
              {files.length === 1 ? <Chip label="Sostituisci tutto" selected={mode === "sostituisci"} onPress={() => setMode("sostituisci")} testID="transfer-mode-replace" /> : null}
            </View>
            {mode === "unisci" ? (
              <MergePreviewBox preview={preview} />
            ) : (
              <>
                <Text style={[styles.sub, { color: colors.error }]}>I dati di questo dispositivo verranno SOSTITUITI da quelli del file. Scrivi RIPRISTINA per confermare.</Text>
                <Input value={word} onChangeText={setWord} autoCapitalize="characters" placeholder="RIPRISTINA" testID="transfer-word" />
              </>
            )}
            <View style={styles.row}>
              <Button label="Annulla" variant="ghost" onPress={close} style={{ flex: 1 }} testID="transfer-cancel" />
              <Button
                label={mode === "unisci" ? "Conferma e unisci/aggiorna" : "Sostituisci"}
                variant={mode === "unisci" ? "primary" : "danger"}
                disabled={mode === "sostituisci" && word.trim().toUpperCase() !== "RIPRISTINA"}
                loading={busy === "import"}
                onPress={doImport}
                style={{ flex: 1 }}
                testID="transfer-import"
              />
            </View>
          </View>
        ) : null}
      </Card>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, flexWrap: "wrap" },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
}));
