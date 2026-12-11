// Allinea dispositivi sulla stessa rete Wi-Fi / hotspot (sistema secondario, su richiesta).
// Chi invia: "Condividi i miei dati" → il pacchetto è disponibile in rete. Chi riceve: i dispositivi vengono trovati da soli,
// si vede l'anteprima (mittente, voci da aggiungere/aggiornare) e si applica solo con "Conferma e unisci/aggiorna".
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { queryClient } from "@/src/query-client";
import { findPeers, lanAvailable, receiveFrom, startSharing, stopSharing, type LanPeer } from "@/src/lib/lan";
import { applyBackups, buildBackup, parseBackup, previewMerge, type BackupFile, type MergePreview } from "@/src/local/backup";
import { setPrefs, usePrefs } from "@/src/lib/prefs";
import { Button, Card, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { MergePreviewBox } from "@/src/components/merge-preview";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

const SHARE_MINUTES = 10;

export function LanSync() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const { deviceName } = usePrefs();
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState<string[] | null>(null); // indirizzi IP mentre condivido
  const [peers, setPeers] = useState<LanPeer[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<{ file: BackupFile; from: string; preview: MergePreview } | null>(null);
  const [manualIp, setManualIp] = useState("");
  const scanning = useRef(false);

  // ricerca automatica mentre il pannello è aperto (e non sto condividendo)
  useEffect(() => {
    if (!open || sharing || incoming || !lanAvailable) return;
    let alive = true;
    scanning.current = true;
    (async () => {
      while (alive) {
        try {
          const found = await findPeers(2500);
          if (alive) setPeers(found);
        } catch {
          if (alive) setPeers([]);
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    })();
    return () => {
      alive = false;
      scanning.current = false;
    };
  }, [open, sharing, incoming]);

  // fine condivisione automatica e alla chiusura della schermata
  useEffect(() => {
    if (!sharing) return;
    const t = setTimeout(() => void stop(), SHARE_MINUTES * 60_000);
    return () => clearTimeout(t);
  }, [sharing]);
  useEffect(() => () => void stopSharing(), []);

  const share = async () => {
    setBusy("share");
    try {
      const data = await buildBackup();
      const json = JSON.stringify(data);
      const counts: Record<string, number> = {};
      for (const [k, v] of Object.entries(data.server ?? {})) counts[k] = v.length;
      const ips = await startSharing(json, { app: "dieseltech", name: deviceName || "Dispositivo", created_at: data.created_at, counts, size: json.length });
      setSharing(ips);
      toast.show("Dati disponibili sulla rete locale");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Condivisione non riuscita", "error");
    } finally {
      setBusy(null);
    }
  };

  const stop = async () => {
    await stopSharing();
    setSharing(null);
  };

  const receive = async (host: string, from: string) => {
    setBusy(host);
    try {
      const file = parseBackup(await receiveFrom(host), from);
      setIncoming({ file, from: file.device || from, preview: await previewMerge([file]) });
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Ricezione non riuscita", "error");
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!incoming) return;
    setBusy("apply");
    try {
      const t = await applyBackups([incoming.file], true);
      toast.show(`Da ${incoming.from}: ${t.nuovi_ricambi} ricambi e ${t.nuovi_lavori} lavori nuovi · ${incoming.preview.updated} voci aggiornate`);
      setIncoming(null);
      void queryClient.invalidateQueries();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Unione non riuscita", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={{ gap: spacing.sm }} testID="lan-sync">
      <View style={styles.row}>
        <MaterialCommunityIcons name="wifi-sync" size={26} color={colors.brandPrimary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Allinea dispositivi in Wi-Fi</Text>
          <Text style={styles.sub}>Stessa rete Wi-Fi o hotspot · senza internet né Bluetooth · solo quando serve</Text>
        </View>
      </View>
      {!lanAvailable ? (
        <Text style={styles.sub} testID="lan-unavailable">
          Disponibile nell&apos;app installata (APK) sui dispositivi Android. Qui usa il file di backup qui sotto.
        </Text>
      ) : !open ? (
        <Button label="Apri allineamento" icon="lan-connect" variant="secondary" onPress={() => setOpen(true)} testID="lan-open" />
      ) : (
        <View style={{ gap: spacing.sm }}>
          <Input label="Nome di questo dispositivo" value={deviceName} onChangeText={(v) => void setPrefs({ deviceName: v })} placeholder="es. Tablet officina" testID="lan-device-name" />

          {sharing ? (
            <View style={styles.box} testID="lan-sharing">
              <View style={styles.row}>
                <ActivityIndicator color={colors.brandPrimary} />
                <Text style={[styles.title, { fontSize: fontSizes.base, flex: 1 }]}>Condivisione attiva</Text>
              </View>
              <Text style={styles.sub}>
                Gli altri dispositivi sulla stessa rete ti vedono come &quot;{deviceName || "Dispositivo"}&quot;. Indirizzo: {sharing.join(", ") || "—"}. Si ferma da sola dopo {SHARE_MINUTES} minuti.
              </Text>
              <Button label="Ferma condivisione" icon="stop-circle-outline" variant="ghost" onPress={() => void stop()} testID="lan-stop" />
            </View>
          ) : (
            <Button label="Condividi i miei dati in rete" icon="access-point" onPress={share} loading={busy === "share"} testID="lan-share" />
          )}

          {incoming ? (
            <View style={{ gap: spacing.sm }} testID="lan-incoming">
              <Text style={styles.title}>Dati da &quot;{incoming.from}&quot;</Text>
              <Text style={styles.sub}>Creati il {new Date(incoming.file.created_at).toLocaleString("it-IT")}</Text>
              <MergePreviewBox preview={incoming.preview} />
              <View style={styles.row}>
                <Button label="Annulla" variant="ghost" onPress={() => setIncoming(null)} style={{ flex: 1 }} testID="lan-cancel" />
                <Button label="Conferma e unisci/aggiorna" icon="check" onPress={confirm} loading={busy === "apply"} style={{ flex: 1 }} testID="lan-confirm" />
              </View>
            </View>
          ) : !sharing ? (
            <View style={{ gap: spacing.sm }}>
              <View style={styles.row}>
                <ActivityIndicator size="small" color={colors.muted} />
                <Text style={[styles.sub, { flex: 1 }]}>{peers.length ? "Dispositivi trovati:" : "Cerco dispositivi che condividono sulla stessa rete…"}</Text>
              </View>
              {peers.map((p) => (
                <View key={p.host} style={styles.peer} testID={`lan-peer-${p.host}`}>
                  <MaterialCommunityIcons name="tablet-cellphone" size={24} color={colors.brandPrimary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.peerName}>{p.info.name}</Text>
                    <Text style={styles.sub}>
                      {new Date(p.info.created_at).toLocaleString("it-IT")} · {(p.info.counts.parts ?? 0)} ricambi · {(p.info.counts.jobs ?? 0)} lavori · {(p.info.counts.customers ?? 0)} clienti
                    </Text>
                  </View>
                  <Button label="Vedi" size="sm" onPress={() => void receive(p.host, p.info.name)} loading={busy === p.host} testID="lan-receive" />
                </View>
              ))}
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Input value={manualIp} onChangeText={setManualIp} placeholder="Non lo trovi? Indirizzo, es. 192.168.1.20" keyboardType="numbers-and-punctuation" testID="lan-manual-ip" />
                </View>
                <Button label="Ricevi" size="sm" variant="secondary" disabled={!manualIp.trim()} loading={busy === manualIp.trim()} onPress={() => void receive(manualIp.trim(), manualIp.trim())} testID="lan-manual-receive" />
              </View>
            </View>
          ) : null}
          <Button label="Chiudi" variant="ghost" size="sm" onPress={() => { void stop(); setOpen(false); setIncoming(null); }} testID="lan-close" />
        </View>
      )}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  box: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  peer: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  peerName: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
}));
