// Backup: automatico ogni giorno sul cloud dell'app, backup manuale, verifica dell'ultimo riuscito, ripristino con conferma scritta.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { safeBack } from "@/src/navigation";
import { Badge, Button, Card, Header, Input, LoadingView, MaterialCommunityIcons, Screen, SectionTitle } from "@/src/components/ui";
import { DataTransfer } from "@/src/components/data-transfer";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

interface Backup { id: string; at: string; date: string; kind: string; size: number; ok: boolean; error?: string; counts?: Record<string, number> }

const when = (at: string) => new Date(at + (at.endsWith("Z") ? "" : "Z")).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });

export default function BackupRoute() {
  return (
    <Protected>
      <BackupScreen />
    </Protected>
  );
}

function BackupScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const [restore, setRestore] = useState<Backup | null>(null);
  const [word, setWord] = useState("");
  const q = useQuery({ queryKey: ["backups"], queryFn: () => api.get<{ last_ok: Backup | null; items: Backup[] }>("/api/backups") });
  const run = useMutation({
    mutationFn: () => api.post<Backup>("/api/backups/run", {}),
    onSuccess: (b) => {
      qc.invalidateQueries({ queryKey: ["backups"] });
      toast.show(b.ok ? "Backup salvato sul cloud" : "Backup non riuscito", b.ok ? undefined : "error");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });
  const doRestore = useMutation({
    mutationFn: () => api.post<{ ok: boolean }>(`/api/backups/${restore!.id}/restore`, { confirm: word }),
    onSuccess: () => {
      setRestore(null);
      setWord("");
      qc.invalidateQueries();
      toast.show("Dati ripristinati. Prima ho salvato un backup di sicurezza.");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });
  const last = q.data?.last_ok;
  const stale = !last || Date.now() - new Date(last.at + "Z").getTime() > 36 * 3600 * 1000;

  return (
    <Screen testID="backup-screen">
      <Header title="Backup e Trasferimento Dati" subtitle="Backup giornaliero sul cloud e file da passare su un altro dispositivo" onBack={() => safeBack(router)} />
      {q.isLoading ? <LoadingView /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }}>
          <Card style={{ gap: spacing.sm, borderColor: stale ? colors.error : colors.success }} testID="backup-last">
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <MaterialCommunityIcons name={stale ? "cloud-alert" : "cloud-check"} size={28} color={stale ? colors.error : colors.success} />
              <Text style={styles.name}>{last ? `Ultimo backup riuscito: ${when(last.at)}` : "Nessun backup riuscito"}</Text>
            </View>
            {last?.counts ? <Text style={styles.sub}>{Object.values(last.counts).reduce((a, b) => a + b, 0)} record salvati · {Math.round(last.size / 1024)} KB</Text> : null}
            <Button label="Fai un backup adesso" icon="cloud-upload-outline" onPress={() => run.mutate()} loading={run.isPending} testID="backup-run" />
          </Card>
          <DataTransfer />
          <SectionTitle>Storico backup</SectionTitle>
          {(q.data?.items ?? []).map((b) => (
            <Card key={b.id} style={styles.row} testID={`backup-${b.id}`}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name}>{when(b.at)}</Text>
                <Text style={styles.sub}>{b.kind}{b.ok ? ` · ${Math.round(b.size / 1024)} KB` : ` · ${b.error ?? "non riuscito"}`}</Text>
              </View>
              {b.ok ? <Button label="Ripristina" size="sm" variant="secondary" onPress={() => setRestore(b)} testID={`backup-restore-${b.id}`} /> : <Badge label="Errore" tone="error" />}
            </Card>
          ))}
        </ScrollView>
      )}
      <Modal visible={!!restore} transparent animationType="fade" onRequestClose={() => { setRestore(null); setWord(""); }}>
        <View style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.error }]} testID="backup-restore-dialog">
            <Text style={styles.name}>Ripristinare il backup del {restore ? when(restore.at) : ""}?</Text>
            <Text style={styles.sub}>Tutti i dati attuali verranno sostituiti con quelli del backup. Prima salvo automaticamente un backup di sicurezza. Scrivi RIPRISTINA per confermare.</Text>
            <Input label="" testID="backup-restore-word" value={word} onChangeText={setWord} autoCapitalize="characters" placeholder="RIPRISTINA" />
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button label="Annulla" variant="secondary" onPress={() => { setRestore(null); setWord(""); }} testID="backup-restore-cancel" style={{ flex: 1 }} />
              <Button label="Ripristina" variant="danger" disabled={word.trim().toUpperCase() !== "RIPRISTINA"} loading={doRestore.isPending} onPress={() => doRestore.mutate()} testID="backup-restore-confirm" style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700", flexShrink: 1 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center", padding: spacing.lg },
  panel: { width: "100%", maxWidth: 440, borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
}));
