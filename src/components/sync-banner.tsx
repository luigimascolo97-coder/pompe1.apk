// Modifiche fatte senza rete: mostra quante aspettano l'invio, le invia appena torna la connessione e segnala gli scarti.

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";

import { clearErrors, flush, status, subscribe, type SyncError } from "@/src/local/outbox";
import { Button, Card, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

export function SyncBanner({ auto = false }: { auto?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const [pending, setPending] = useState(0);
  const [errors, setErrors] = useState<SyncError[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const s = await status();
    setPending(s.pending);
    setErrors(s.errors);
  }, []);

  const send = useCallback(
    async (manual: boolean) => {
      if (!(await status()).pending) return;
      setBusy(manual);
      try {
        const sent = await flush();
        const left = (await status()).pending;
        if (sent > 0) qc.invalidateQueries();
        if (manual) toast.show(left ? "Ancora senza rete: riprovo più tardi" : `Inviate ${sent} modifiche`, left ? "error" : undefined);
        else if (sent > 0 && !left) toast.show(`Rete tornata: inviate ${sent} modifiche`);
      } finally {
        setBusy(false);
      }
    },
    [qc, toast],
  );

  useEffect(() => {
    void Promise.resolve().then(refresh);
    const un = subscribe(() => void refresh());
    if (!auto) return un;
    // invio automatico: all'apertura, al ritorno nell'app e ogni 30 secondi
    void Promise.resolve().then(() => send(false));
    const id = setInterval(() => void send(false), 30000);
    const sub = AppState.addEventListener("change", (s) => s === "active" && void send(false));
    // sul web parte appena torna la connessione
    const w = (globalThis as { addEventListener?: (e: string, f: () => void) => void; removeEventListener?: (e: string, f: () => void) => void });
    const online = () => void send(false);
    w.addEventListener?.("online", online);
    return () => {
      w.removeEventListener?.("online", online);
      un();
      clearInterval(id);
      sub.remove();
    };
  }, [auto, refresh, send]);

  // senza server configurato tutto vive sul telefono: niente avvisi di invio
  if ((!pending && !errors.length) || !process.env.EXPO_PUBLIC_BACKEND_URL) return null;
  return (
    <Card testID="sync-banner" style={{ gap: spacing.sm }}>
      {pending ? (
        <View style={styles.row}>
          <MaterialCommunityIcons name="cloud-upload-outline" size={22} color={colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title} testID="sync-pending-count">
              {pending === 1 ? "1 modifica da inviare" : `${pending} modifiche da inviare`}
            </Text>
            <Text style={styles.sub}>Già salvate e visibili sul telefono · copia al server quando è raggiungibile</Text>
          </View>
          <Button label="Invia" size="sm" loading={busy} onPress={() => send(true)} testID="sync-send-now" />
        </View>
      ) : null}
      {errors.length ? (
        <View style={{ gap: 4 }} testID="sync-errors">
          <Text style={[styles.title, { color: colors.error }]}>Non inviate (rifiutate dal server)</Text>
          {errors.slice(0, 5).map((e, i) => (
            <Text key={i} style={styles.sub}>
              • {e.label}: {e.message}
            </Text>
          ))}
          <Button label="Ho capito" size="sm" variant="ghost" onPress={() => void clearErrors()} testID="sync-errors-clear" />
        </View>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { fontSize: fontSizes.base, fontWeight: "700", color: c.onSurface },
  sub: { fontSize: fontSizes.sm, color: c.muted },
}));
