// Tagliando a km (default ogni 15.000 km): aggiorna i km e segna il tagliando fatto.

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { parseImporto } from "@/src/lib/format";
import type { Vehicle } from "@/src/lib/types";
import { Badge, Button, Card, ConfirmDialog, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes } from "@/src/theme";

const fmtKm = (n: number) => `${Math.round(n).toLocaleString("it-IT")} km`;

export function VehicleService({ vehicle }: { vehicle: Vehicle }) {
  const styles = useStyles();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [km, setKm] = useState(vehicle.km ? String(Math.round(vehicle.km)) : "");
  const [interval, setInterval] = useState(String(vehicle.service_interval_km ?? 15000));
  const [planned, setPlanned] = useState(vehicle.service_date ?? "");
  const [confirm, setConfirm] = useState<{ n: number; i: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const every = vehicle.service_interval_km || 15000;
  const next = (vehicle.last_service_km || 0) + every;
  const remaining = next - (vehicle.km || 0);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["vehicle", vehicle.id] });
    queryClient.invalidateQueries({ queryKey: ["vehicles"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["calendar-events"] });
  };
  const read = () => {
    const n = parseImporto(km.replace(/\./g, ""));
    const i = parseImporto(interval);
    if (isNaN(n) || n < 0) return setError("Km non validi"), null;
    if (isNaN(i) || i <= 0) return setError("Intervallo non valido"), null;
    if (planned.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(planned.trim())) return setError("Data tagliando nel formato AAAA-MM-GG"), null;
    setError(null);
    return { n, i };
  };

  const save = useMutation({
    mutationFn: (v: { n: number; i: number }) => api.patch(`/api/vehicles/${vehicle.id}`, { km: v.n, service_interval_km: v.i, service_date: planned.trim() || null }),
    onSuccess: () => {
      refresh();
      toast.show(planned.trim() ? "Salvato · tagliando nel calendario" : "Km aggiornati");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const done = useMutation({
    mutationFn: (v: { n: number; i: number }) =>
      api.patch(`/api/vehicles/${vehicle.id}`, { service_interval_km: v.i }).then(() => api.post(`/api/vehicles/${vehicle.id}/service`, { km: v.n })),
    onSuccess: () => {
      refresh();
      setConfirm(null);
      setPlanned("");
      toast.show("Tagliando registrato");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });

  return (
    <Card style={{ gap: spacing.sm }} testID="veicolo-tagliando">
      <View style={styles.head}>
        <Text style={styles.title}>Tagliando ogni {fmtKm(every)}</Text>
        {vehicle.km ? <Badge label={remaining <= 0 ? `Scaduto da ${fmtKm(-remaining)}` : `Tra ${fmtKm(remaining)}`} tone={remaining <= 0 ? "error" : remaining <= 1000 ? "warning" : "success"} /> : null}
      </View>
      <Text style={styles.sub}>
        {vehicle.km ? `Ultimo tagliando a ${fmtKm(vehicle.last_service_km || 0)} · prossimo a ${fmtKm(next)}` : "Inserisci i km attuali del mezzo per avere l'avviso del tagliando"}
      </Text>
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Input label="Km attuali" testID="veicolo-input-km" value={km} onChangeText={(v) => { setKm(v); setError(null); }} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Ogni (km)" testID="veicolo-input-intervallo" value={interval} onChangeText={(v) => { setInterval(v); setError(null); }} keyboardType="number-pad" />
        </View>
      </View>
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
