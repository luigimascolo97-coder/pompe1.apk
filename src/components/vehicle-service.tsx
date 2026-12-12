// Tagliando a km (default ogni 15.000 km): aggiorna i km e segna il tagliando fatto.

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/src/lib/api";
import type { Vehicle } from "@/src/lib/types";
import { Badge, Button, Card, ConfirmDialog, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes } from "@/src/theme";

const fmtKm = (n: number) => `${Math.round(n).toLocaleString("it-IT")} km`;
// km interi scritti in qualsiasi modo: "185000", "185.000", "185 000", "185.000,5"
const parseKm = (v: string) => {
  const digits = v.trim().replace(/[,.]\d{1,2}$/, "").replace(/\D/g, "");
  return digits ? Number(digits) : NaN;
};
const kmText = (n?: number | null) => (n ? String(Math.round(n)) : "");

export function VehicleService({ vehicle }: { vehicle: Vehicle }) {
  const styles = useStyles();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [km, setKm] = useState(kmText(vehicle.km));
  const [interval, setInterval] = useState(String(Math.round(vehicle.service_interval_km || 15000)));
  const [last, setLast] = useState(kmText(vehicle.last_service_km));
  const [planned, setPlanned] = useState(vehicle.service_date ?? "");
  const [confirm, setConfirm] = useState<{ n: number; i: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const every = vehicle.service_interval_km || 15000;
  const lastKm = vehicle.last_service_km || 0;
  const next = lastKm + every;
  const remaining = next - (vehicle.km || 0);
  const refresh = () => queryClient.invalidateQueries();
  const read = () => {
    const n = parseKm(km);
    const i = parseKm(interval);
    const l = last.trim() ? parseKm(last) : null;
    if (isNaN(n)) return setError("Scrivi i km attuali del mezzo"), null;
    if (isNaN(i) || i <= 0) return setError("Scrivi ogni quanti km va fatto il tagliando"), null;
    if (l !== null && isNaN(l)) return setError("Km dell'ultimo tagliando non validi"), null;
    if (planned.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(planned.trim())) return setError("Data tagliando nel formato AAAA-MM-GG"), null;
    setError(null);
    return { n, i, l };
  };

  const save = useMutation({
    mutationFn: (v: { n: number; i: number; l: number | null }) =>
      api.patch(`/api/vehicles/${vehicle.id}`, { km: v.n, service_interval_km: v.i, ...(v.l !== null ? { last_service_km: v.l } : {}), service_date: planned.trim() || null }),
    onSuccess: () => {
      refresh();
      toast.show(planned.trim() ? "Salvato · tagliando nel calendario" : "Km aggiornati");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const done = useMutation({
    mutationFn: (v: { n: number; i: number }) =>
      api.patch(`/api/vehicles/${vehicle.id}`, { service_interval_km: v.i }).then(() => api.post(`/api/vehicles/${vehicle.id}/service`, { km: v.n })),
    onSuccess: (_r, v) => {
      refresh();
      setConfirm(null);
      setPlanned("");
      toast.show(`Tagliando registrato · prossimo a ${fmtKm(v.n + v.i)}`);
    },
    onError: (e) => {
      setConfirm(null);
      setError(e instanceof Error ? e.message : "Errore");
    },
  });

  return (
    <Card style={{ gap: spacing.sm }} testID="veicolo-tagliando">
      <View style={styles.head}>
        <Text style={styles.title}>Tagliando ogni {fmtKm(every)}</Text>
        {!vehicle.km ? null : !lastKm ? (
          <Badge label="Da registrare" tone="neutral" testID="veicolo-tagliando-badge" />
        ) : (
          <Badge label={remaining <= 0 ? `Scaduto da ${fmtKm(-remaining)}` : `Tra ${fmtKm(remaining)}`} tone={remaining <= 0 ? "error" : remaining <= 1000 ? "warning" : "success"} testID="veicolo-tagliando-badge" />
        )}
      </View>
      <Text style={styles.sub} testID="veicolo-tagliando-stato">
        {!vehicle.km
          ? "Inserisci i km attuali del mezzo per avere l'avviso del tagliando"
          : !lastKm
            ? `Km attuali ${fmtKm(vehicle.km)} · ultimo tagliando non ancora registrato: premi "Tagliando fatto" (o scrivi a quanti km è stato fatto) per far partire il conteggio`
            : `Km attuali ${fmtKm(vehicle.km)} · ultimo tagliando a ${fmtKm(lastKm)} · prossimo a ${fmtKm(next)}`}
      </Text>
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Input label="Km attuali" testID="veicolo-input-km" value={km} onChangeText={(v) => { setKm(v); setError(null); }} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Ogni (km)" testID="veicolo-input-intervallo" value={interval} onChangeText={(v) => { setInterval(v); setError(null); }} keyboardType="number-pad" />
        </View>
      </View>
      <Input label="Ultimo tagliando fatto a (km)" testID="veicolo-input-ultimo-tagliando" value={last} onChangeText={(v) => { setLast(v); setError(null); }} keyboardType="number-pad" placeholder="Facoltativo" />
      <Input label="Tagliando prenotato il (AAAA-MM-GG)" testID="veicolo-input-data-tagliando" value={planned} onChangeText={(v) => { setPlanned(v); setError(null); }} placeholder="Facoltativo: compare nel calendario" />
      {error ? (
        <Text style={styles.error} testID="veicolo-tagliando-error">
          {error}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        <Button label="Aggiorna km" icon="counter" variant="secondary" size="sm" onPress={() => { const v = read(); if (v) save.mutate(v); }} loading={save.isPending} testID="veicolo-km-save" style={{ flex: 1 }} />
        <Button label="Tagliando fatto" icon="wrench-check" size="sm" onPress={() => { const v = read(); if (v) setConfirm(v); }} testID="veicolo-service-done" style={{ flex: 1 }} />
      </View>
      <ConfirmDialog
        visible={!!confirm}
        title="Tagliando fatto?"
        message={confirm ? `Il conteggio riparte da ${fmtKm(confirm.n)}: prossimo tagliando a ${fmtKm(confirm.n + confirm.i)}` : ""}
        confirmLabel="Conferma"
        destructive={false}
        onConfirm={() => confirm && done.mutate(confirm)}
        onCancel={() => setConfirm(null)}
        loading={done.isPending}
      />
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, textTransform: "uppercase", flex: 1 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  error: { color: colors.error, fontSize: fontSizes.sm },
}));
