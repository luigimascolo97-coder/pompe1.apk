// Trasferimento merce tra magazzino officina e magazzini dei mezzi aziendali.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Modal, Platform, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { api } from "@/src/lib/api";
import { parseImporto } from "@/src/lib/format";
import type { Part, Vehicle } from "@/src/lib/types";
import { Button, Chip, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export function TransferSheet({ part, onClose }: { part: Part | null; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [to, setTo] = useState<string | null>(null);
  const [qty, setQty] = useState("1");
  const [error, setError] = useState<string | null>(null);

  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles"), enabled: !!part });
  const options = [
    ...(part?.vehicle_id ? [{ value: "officina", label: "Officina" }] : []),
    ...(vehiclesQ.data ?? []).filter((v) => v.id !== part?.vehicle_id && v.vehicle_type !== "personale").map((v) => ({ value: v.id, label: v.plate ? `${v.name} · ${v.plate}` : v.name })),
  ];

  useEffect(() => {
    if (part) {
      setQty("1");
      setError(null);
      setTo(part.vehicle_id ? "officina" : null);
    }
  }, [part]);
  useEffect(() => {
    if (part && !to && options.length >= 1 && (options.length === 1 || !part.vehicle_id)) setTo(options[0].value);
  }, [part, to, options]);

  const move = useMutation({
    mutationFn: () => api.post(`/api/parts/${part!.id}/transfer`, { to, quantity: parseImporto(qty) }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      toast.show(`${parseImporto(qty)} pz spostati in ${options.find((o) => o.value === to)?.label ?? ""}`);
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });

  const submit = () => {
    const n = parseImporto(qty);
    if (!to) return setError("Scegli dove spostare la merce");
    if (isNaN(n) || n <= 0) return setError("Quantità non valida");
    if (part && n > part.quantity) return setError(`Giacenza insufficiente: disponibili ${part.quantity} pz`);
    setError(null);
    move.mutate();
  };

  return (
    <Modal visible={!!part} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
        <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="transfer-sheet">
          <Text style={styles.title}>{part?.vehicle_id ? "Sposta merce" : "→ Furgone"}</Text>
          <Text style={styles.sub}>
            {part?.name} · disponibili {part?.quantity ?? 0} pz
          </Text>
          <Text style={styles.label}>Destinazione{options.length > 1 ? " · scegli il furgone" : ""}</Text>
          {options.length === 0 && !vehiclesQ.isLoading ? (
            <Text style={styles.sub}>Aggiungi un mezzo in Flotta per avere un magazzino furgone.</Text>
          ) : (
            <View style={styles.chips}>
              {options.map((o) => (
                <Chip key={o.value} label={o.label} selected={to === o.value} onPress={() => setTo(o.value)} testID={`transfer-to-${o.value}`} />
              ))}
            </View>
          )}
          <Text style={styles.label}>Quantità da spostare (max {part?.quantity ?? 0})</Text>
          <View style={styles.stepper}>
            <Button label="−" variant="secondary" size="sm" onPress={() => { setQty(String(Math.max(1, (parseImporto(qty) || 1) - 1))); setError(null); }} testID="transfer-minus" style={{ width: 56 }} />
            <View style={{ flex: 1 }}>
              <Input testID="transfer-qty-input" value={qty} onChangeText={(v) => {
                  const n = parseImporto(v);
                  setQty(part && !isNaN(n) && n > part.quantity ? String(part.quantity) : v);
                  setError(null);
                }} keyboardType="decimal-pad" />
            </View>
            <Button label="+" variant="secondary" size="sm" onPress={() => { setQty(String(Math.min(part?.quantity ?? 1, (parseImporto(qty) || 0) + 1))); setError(null); }} testID="transfer-plus" style={{ width: 56 }} />
          </View>
          {error ? (
            <Text style={styles.error} testID="transfer-error">
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button label="Annulla" variant="secondary" size="sm" onPress={onClose} testID="transfer-cancel-button" style={{ flex: 1 }} />
            <Button label="Conferma" icon="check" size="sm" onPress={submit} loading={move.isPending} testID="transfer-save-button" style={{ flex: 1 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  stepper: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
}));
