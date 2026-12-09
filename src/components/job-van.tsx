// Lavoro fuori sede: pezzi da portare (non scalati) e copia nella lista di carico del furgone.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Modal, Platform, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { api } from "@/src/lib/api";
import { parseImporto } from "@/src/lib/format";
import type { Job, Part, Vehicle } from "@/src/lib/types";
import { Button, Card, Chip, IconButton, Input, SelectSheet } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export function JobVanSection({ job }: { job: Job }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [picker, setPicker] = useState(false);
  const [selected, setSelected] = useState<Part | null>(null);
  const [qty, setQty] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [vehicleId, setVehicleId] = useState<string | null>(null);

  const partsQ = useQuery({ queryKey: ["parts", "officina"], queryFn: () => api.get<Part[]>("/api/parts?warehouse=officina") });
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const vehicles = vehiclesQ.data ?? [];
  const target = vehicleId ?? vehicles[0]?.id ?? null;
  const lines = job.needed_parts ?? [];
  const allCopied = lines.length > 0 && lines.every((l) => (l.copied_qty ?? 0) >= l.quantity);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["job", job.id] });
    queryClient.invalidateQueries({ queryKey: ["loadlist"] });
  };
  const add = useMutation({
    mutationFn: () => api.post<Job>(`/api/jobs/${job.id}/needed`, { part_id: selected!.id, quantity: parseImporto(qty) }),
    onSuccess: () => {
      refresh();
      setSelected(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const remove = useMutation({
    mutationFn: (lineId: string) => api.delete<Job>(`/api/jobs/${job.id}/needed/${lineId}`),
    onSuccess: refresh,
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });
  const copy = useMutation({
    mutationFn: () => api.post<{ added: number; skipped: string[] }>(`/api/jobs/${job.id}/needed/to-loadlist`, { vehicle_id: target }),
    onSuccess: (r) => {
      refresh();
      toast.show(`${r.added} pezzi copiati nella lista di carico${r.skipped.length ? ` · ${r.skipped.length} non più in magazzino` : ""}`);
      router.push(`/carico/${target}`);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const submit = () => {
    const n = parseImporto(qty);
    if (isNaN(n) || n <= 0) return setError("Quantità non valida");
    setError(null);
    add.mutate();
  };

  return (
    <View style={styles.section} testID="job-van-section">
      <View style={styles.titleRow}>
        <Text style={styles.sectionLabel}>Pezzi da portare (fuori sede)</Text>
        <Button label="Aggiungi" icon="plus" size="sm" variant="secondary" onPress={() => setPicker(true)} testID="job-needed-add-button" />
      </View>
      {lines.length === 0 ? (
        <Text style={styles.sub}>Per un intervento fuori sede, elenca qui i pezzi da caricare sul furgone. Non vengono scalati finché non li carichi.</Text>
      ) : (
        <Card style={styles.card}>
          {lines.map((l) => (
            <View key={l.id} style={styles.line} testID={`job-needed-line-${l.id}`}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{l.name}</Text>
                <Text style={styles.sub}>
                  {l.code ? `Cod. ${l.code} · ` : ""}
                  {(l.copied_qty ?? 0) >= l.quantity ? "già nella lista di carico" : (l.copied_qty ?? 0) > 0 ? `${l.quantity - (l.copied_qty ?? 0)} da copiare` : "da copiare"}
                </Text>
              </View>
              <Text style={styles.qty}>{l.quantity}</Text>
              <IconButton icon="close" tone="danger" onPress={() => remove.mutate(l.id)} testID={`job-needed-remove-${l.id}`} />
            </View>
          ))}
          {vehicles.length > 1 ? (
            <View style={styles.chips}>
              {vehicles.map((v) => (
                <Chip key={v.id} label={v.name} selected={target === v.id} onPress={() => setVehicleId(v.id)} testID={`job-needed-vehicle-${v.id}`} />
              ))}
            </View>
          ) : null}
          {target ? (
            <Button
              label={allCopied ? "Già nella lista di carico" : "Copia nella lista di carico"}
              icon="clipboard-arrow-right-outline"
              onPress={() => (allCopied ? router.push(`/carico/${target}`) : copy.mutate())}
              variant={allCopied ? "secondary" : "primary"}
              loading={copy.isPending}
              full
              testID="job-needed-copy-button"
            />
          ) : (
            <Text style={styles.sub}>Aggiungi un mezzo in Flotta per usare la lista di carico.</Text>
          )}
        </Card>
      )}

      <SelectSheet
        visible={picker}
        title="Pezzo dall'officina"
        options={(partsQ.data ?? []).map((p) => ({ value: p.id, label: p.name, sub: `${p.code ? `Cod. ${p.code} · ` : ""}In officina ${p.quantity}` }))}
        value={null}
        onSelect={(v) => {
          setSelected((partsQ.data ?? []).find((p) => p.id === v) ?? null);
          setQty("1");
          setError(null);
        }}
        onClose={() => setPicker(false)}
        testID="job-needed-picker"
      />
      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
            <Text style={styles.panelTitle}>{selected?.name}</Text>
            <Text style={styles.sub}>In officina: {selected?.quantity ?? 0} pz</Text>
            <Input label="Quantità da portare" testID="job-needed-qty-input" value={qty} onChangeText={(v) => {
              setQty(v);
              setError(null);
            }} keyboardType="decimal-pad" autoFocus />
            {error ? (
              <Text style={styles.error} testID="job-needed-error">
                {error}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setSelected(null)} testID="job-needed-cancel-button" style={{ flex: 1 }} />
              <Button label="Aggiungi" size="sm" onPress={submit} loading={add.isPending} testID="job-needed-save-button" style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  section: { gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  sectionLabel: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5, flex: 1 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  card: { gap: spacing.sm },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.divider },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  qty: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 22, minWidth: 32, textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  panelTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
}));
