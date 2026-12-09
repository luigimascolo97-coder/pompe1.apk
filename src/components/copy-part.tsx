// Copia di un articolo di magazzino (stesso magazzino, officina o furgone): la copia parte con giacenza 0.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Modal, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import type { Part, Vehicle } from "@/src/lib/types";
import { Button, Chip } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export function CopyPartSheet({ part, visible, onClose }: { part: Part; visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [to, setTo] = useState("same");
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles"), enabled: visible });
  const options = [
    { value: "same", label: "Stesso magazzino" },
    ...(part.vehicle_id ? [{ value: "officina", label: "Officina" }] : []),
    ...(vehiclesQ.data ?? []).filter((v) => v.id !== part.vehicle_id).map((v) => ({ value: v.id, label: v.name })),
  ];

  const copy = useMutation({
    mutationFn: () => api.post<Part>(`/api/parts/${part.id}/copy`, { to }),
    onSuccess: (p) => {
      queryClient.invalidateQueries({ queryKey: ["parts"] });
      toast.show("Articolo copiato: modifica i dati e salva");
      onClose();
      router.replace(`/ricambio/${p.id}`);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="copy-part-sheet">
          <Text style={styles.title}>Copia articolo</Text>
          <Text style={styles.sub}>Crea un nuovo articolo con gli stessi dati di «{part.name}» (giacenza 0).</Text>
          <View style={styles.chips}>
            {options.map((o) => (
              <Chip key={o.value} label={o.label} selected={to === o.value} onPress={() => setTo(o.value)} testID={`copy-to-${o.value}`} />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <Button label="Annulla" variant="secondary" size="sm" onPress={onClose} testID="copy-cancel-button" style={{ flex: 1 }} />
            <Button label="Copia" icon="content-copy" size="sm" onPress={() => copy.mutate()} loading={copy.isPending} testID="copy-save-button" style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
}));
