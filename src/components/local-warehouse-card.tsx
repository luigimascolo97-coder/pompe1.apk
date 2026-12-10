// Impostazioni: magazzino sul telefono (offline). Porta i dati dal server, attiva/disattiva, mostra lo stato.

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Switch, Text, View } from "react-native";

import { api, serverRequest } from "@/src/lib/api";
import { localEnabled, replaceAll, setLocalEnabled, stats } from "@/src/local/store";
import { Button, Card, ConfirmDialog, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

type Snapshot = Parameters<typeof replaceAll>[0];

// prima apertura con rete: copia il magazzino sul telefono e lo attiva, senza dover premere nulla
let autoRunning = false;
export async function autoLocalWarehouse(): Promise<void> {
  if (autoRunning || (await stats()).imported_at) return;
  autoRunning = true;
  try {
    const snap = await serverRequest<Snapshot>("/api/offline/warehouse"); // il magazzino resta locale anche durante la copia
    await replaceAll(snap);
    await setLocalEnabled(true);
  } catch {
    // senza rete: il magazzino resta sul telefono (vuoto o importato da file); riprovo la copia alla prossima apertura
    await setLocalEnabled(true);
  } finally {
    autoRunning = false;
  }
}

export function LocalWarehouseCard() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [on, setOn] = useState(false);
  const [info, setInfo] = useState<{ parts: number; moves: number; imported_at: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const refresh = async () => {
    setOn(await localEnabled());
    setInfo(await stats());
  };
  useEffect(() => {
    refresh();
  }, []);

  const importNow = async () => {
    setConfirm(false);
    setBusy(true);
    const wasOn = await localEnabled();
    try {
      await setLocalEnabled(false); // la copia arriva dal server
      const snap = await api.get<Snapshot>("/api/offline/warehouse");
      await replaceAll(snap);
      await setLocalEnabled(true);
      qc.invalidateQueries();
      toast.show(`Magazzino sul telefono: ${snap.parts.length} articoli`);
    } catch (e) {
      await setLocalEnabled(wasOn);
      toast.show(e instanceof Error ? e.message : "Importazione non riuscita", "error");
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const toggle = async (v: boolean) => {
    if (v && !info?.imported_at) return setConfirm(true);
    await setLocalEnabled(v);
    qc.invalidateQueries();
    refresh();
    toast.show(v ? "Magazzino: uso i dati del telefono" : "Magazzino: uso i dati del server");
  };

  return (
    <Card style={{ gap: spacing.sm }} testID="local-warehouse-card">
      <View style={styles.row}>
        <MaterialCommunityIcons name="cellphone-arrow-down" size={24} color={colors.brandPrimary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Magazzino sul telefono</Text>
          <Text style={styles.sub}>Officina e furgoni funzionano anche senza internet. La copia si fa da sola alla prima apertura con rete.</Text>
        </View>
        <Switch value={on} onValueChange={toggle} disabled={busy} trackColor={{ true: colors.brandPrimary, false: colors.border }} style={{ minHeight: 44 }} testID="local-warehouse-switch" />
      </View>
      <Text style={styles.sub} testID="local-warehouse-info">
        {info?.imported_at
          ? `${info.parts} articoli e ${info.moves} movimenti sul telefono · copiati il ${new Date(info.imported_at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}`
          : "Nessuna copia sul telefono"}
      </Text>
      {on ? <Text style={[styles.sub, { color: colors.warning }]}>Ancora sul server: scansione documenti, listini, registra acquisto, Diesel AI e le statistiche.</Text> : null}
      {info?.imported_at ? <Button label="Ricopia dal server" icon="download" variant="ghost" size="sm" loading={busy} onPress={() => setConfirm(true)} testID="local-warehouse-import" /> : null}
      <ConfirmDialog
        visible={confirm}
        title="Copiare il magazzino sul telefono?"
        message={info?.imported_at ? "La copia attuale sul telefono verrà sostituita con i dati del server." : "Scarico articoli, movimenti, liste di carico e prezzi. Poi il magazzino funziona anche senza internet."}
        confirmLabel="Copia"
        destructive={!!info?.imported_at}
        onConfirm={importNow}
        onCancel={() => setConfirm(false)}
      />
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
}));
