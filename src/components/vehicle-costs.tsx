// Costi del mezzo per anno: carburante, tagliandi, riparazioni... più i rinnovi (assicurazione, bollo, revisione).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Modal, Platform, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { api } from "@/src/lib/api";
import { eur, fmtDate, parseImporto, todayStr } from "@/src/lib/format";
import { Button, Card, Chip, ConfirmDialog, IconButton, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface CostRow {
  id: string;
  source: "costo" | "rinnovo";
  kind: string;
  label: string;
  amount: number;
  date: string;
  km: number | null;
  liters: number | null;
  notes: string;
}
export interface CostSummary {
  vehicle_id: string;
  name: string;
  plate: string;
  total: number;
  by_kind: { kind: string; label: string; total: number; count: number }[];
  fuel_total: number;
  liters: number;
  km_driven: number | null;
  cost_per_km: number | null;
}

export const COST_KINDS: [string, string, "gas-station" | "wrench" | "car-wrench" | "tire" | "boom-gate" | "dots-horizontal"][] = [
  ["carburante", "Carburante", "gas-station"],
  ["tagliando", "Tagliando", "wrench"],
  ["riparazione", "Riparazioni", "car-wrench"],
  ["gomme", "Gomme", "tire"],
  ["pedaggi", "Pedaggi e parcheggi", "boom-gate"],
  ["altro", "Altro", "dots-horizontal"],
];
const dec = (n: number) => String(n).replace(".", ",");

export function VehicleCosts({ vehicleId }: { vehicleId: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [year, setYear] = useState(new Date().getFullYear());
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("carburante");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(todayStr());
  const [km, setKm] = useState("");
  const [liters, setLiters] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<CostRow | null>(null);

  const q = useQuery({
    queryKey: ["vehicle-costs", vehicleId, year],
    queryFn: () => api.get<CostSummary & { items: CostRow[]; years: number[] }>(`/api/vehicles/${vehicleId}/costs?year=${year}`),
  });
  const d = q.data;
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["vehicle-costs"] });
    queryClient.invalidateQueries({ queryKey: ["fleet-costs"] });
    queryClient.invalidateQueries({ queryKey: ["vehicle", vehicleId] });
  };

  const add = useMutation({
    mutationFn: () =>
      api.post(`/api/vehicles/${vehicleId}/costs`, {
        kind,
        amount: parseImporto(amount),
        date: day,
        km: km.trim() ? parseImporto(km.replace(/\./g, "")) : null,
        liters: kind === "carburante" && liters.trim() ? parseImporto(liters) : null,
        notes,
      }),
    onSuccess: () => {
      refresh();
      setOpen(false);
      if (day.slice(0, 4) !== String(year)) setYear(Number(day.slice(0, 4)));
      toast.show("Costo registrato");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const remove = useMutation({
    mutationFn: (c: CostRow) => api.delete(`/api/vehicles/${vehicleId}/costs/${c.id}`),
    onSuccess: () => {
      refresh();
      setToDelete(null);
      toast.show("Costo eliminato");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const start = () => {
    setKind("carburante");
    setAmount("");
    setDay(todayStr());
    setKm("");
    setLiters("");
    setNotes("");
    setError(null);
    setOpen(true);
  };
  const submit = () => {
    const a = parseImporto(amount);
    if (isNaN(a) || a <= 0) return setError("Importo non valido");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return setError("Data nel formato AAAA-MM-GG");
    if (km.trim() && (isNaN(parseImporto(km.replace(/\./g, ""))) || parseImporto(km.replace(/\./g, "")) < 0)) return setError("Km non validi");
    if (liters.trim() && (isNaN(parseImporto(liters)) || parseImporto(liters) < 0)) return setError("Litri non validi");
    setError(null);
    add.mutate();
  };

  return (
    <Card style={{ gap: spacing.sm }} testID="veicolo-costi">
      <View style={styles.head}>
        <Text style={styles.title}>Costi del mezzo</Text>
        <Button label="Aggiungi" icon="plus" size="sm" variant="secondary" onPress={start} testID="veicolo-costi-add" />
      </View>
      <View style={styles.chips}>
        {(d?.years ?? [year]).map((y) => (
          <Chip key={y} label={String(y)} selected={y === year} onPress={() => setYear(y)} testID={`veicolo-costi-year-${y}`} />
        ))}
      </View>
      {q.isLoading ? (
        <Text style={styles.sub}>Caricamento…</Text>
      ) : q.isError || !d ? (
        <Text style={styles.error}>Impossibile caricare i costi</Text>
      ) : (
        <>
          <View style={styles.kpis}>
            <View style={styles.kpi}>
              <Text style={styles.sub}>Totale {year}</Text>
              <Text style={styles.kpiValue} testID="veicolo-costi-total">
                {eur(d.total)}
              </Text>
            </View>
            <View style={styles.kpi}>
              <Text style={styles.sub}>Costo al km</Text>
              <Text style={styles.kpiValue} testID="veicolo-costi-km">
                {d.cost_per_km ? eur(d.cost_per_km) : "—"}
              </Text>
            </View>
          </View>
          {d.km_driven ? (
            <Text style={styles.sub}>
              {Math.round(d.km_driven).toLocaleString("it-IT")} km percorsi
              {d.liters ? ` · ${dec(d.liters)} L di carburante` : ""}
            </Text>
          ) : (
            <Text style={styles.sub}>Inserisci i km nei rifornimenti per calcolare il costo al km</Text>
          )}
          {d.by_kind.map((k) => (
            <View key={k.kind} style={{ gap: 4 }} testID={`veicolo-costi-kind-${k.kind}`}>
              <View style={styles.head}>
                <Text style={styles.name}>
                  {k.label} <Text style={styles.sub}>· {k.count}</Text>
                </Text>
                <Text style={styles.amount}>{eur(k.total)}</Text>
              </View>
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${d.total ? (k.total / d.total) * 100 : 0}%`, backgroundColor: colors.brandPrimary }]} />
              </View>
            </View>
          ))}
          {d.items.length === 0 ? <Text style={styles.sub}>Nessun costo nel {year}</Text> : null}
          {d.items.slice(0, 30).map((c) => (
            <View key={`${c.source}-${c.id}`} style={styles.row} testID={`veicolo-costo-${c.id}`}>
              <MaterialCommunityIcons name={COST_KINDS.find((x) => x[0] === c.kind)?.[2] ?? "file-certificate-outline"} size={20} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{c.label}</Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {[fmtDate(c.date), c.km ? `${Math.round(c.km).toLocaleString("it-IT")} km` : "", c.liters ? `${dec(c.liters)} L` : "", c.source === "rinnovo" ? "da rinnovi" : "", c.notes].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Text style={styles.amount}>{eur(c.amount)}</Text>
              {c.source === "costo" ? <IconButton icon="close" tone="danger" onPress={() => setToDelete(c)} testID={`veicolo-costo-delete-${c.id}`} /> : null}
            </View>
          ))}
        </>
      )}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="veicolo-costi-sheet">
            <Text style={styles.title}>Nuovo costo</Text>
            <View style={styles.chips}>
              {COST_KINDS.map(([v, l]) => (
                <Chip key={v} label={l} selected={kind === v} onPress={() => setKind(v)} testID={`veicolo-costi-kind-chip-${v}`} />
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Input label="Importo €" testID="veicolo-costi-amount" value={amount} onChangeText={(v) => { setAmount(v); setError(null); }} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Data (AAAA-MM-GG)" testID="veicolo-costi-date" value={day} onChangeText={(v) => { setDay(v); setError(null); }} />
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Input label="Km (facoltativo)" testID="veicolo-costi-kmval" value={km} onChangeText={(v) => { setKm(v); setError(null); }} keyboardType="number-pad" />
              </View>
              {kind === "carburante" ? (
                <View style={{ flex: 1 }}>
                  <Input label="Litri" testID="veicolo-costi-liters" value={liters} onChangeText={(v) => { setLiters(v); setError(null); }} keyboardType="decimal-pad" />
                </View>
              ) : null}
            </View>
            <Input label="Note" testID="veicolo-costi-notes" value={notes} onChangeText={setNotes} />
            {error ? (
              <Text style={styles.error} testID="veicolo-costi-error">
                {error}
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setOpen(false)} testID="veicolo-costi-cancel" style={{ flex: 1 }} />
              <Button label="Salva" icon="content-save" size="sm" onPress={submit} loading={add.isPending} testID="veicolo-costi-save" style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <ConfirmDialog
        visible={!!toDelete}
        title="Eliminare il costo?"
        message={toDelete ? `${toDelete.label} del ${fmtDate(toDelete.date)} · ${eur(toDelete.amount)}` : ""}
        confirmLabel="Elimina"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
        loading={remove.isPending}
      />
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, textTransform: "uppercase", flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  kpis: { flexDirection: "row", gap: spacing.sm },
  kpi: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  kpiValue: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "400" },
  amount: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.base },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.xs },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 440, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  error: { color: colors.error, fontSize: fontSizes.sm },
}));
