// Comandi rapidi dell'assistente: un tocco invia il comando (o lo prepara da completare), tieni premuto per eliminarlo.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { api } from "@/src/lib/api";
import { Button, ConfirmDialog, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

export interface QuickCommand {
  id: string;
  label: string;
  text: string;
  autosend: boolean;
  icon: string;
  uses: number;
}

export function QuickCommands({ onRun, onPrefill, draft, disabled }: { onRun: (text: string) => void; onPrefill: (text: string) => void; draft: string; disabled: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [cmd, setCmd] = useState("");
  const [autosend, setAutosend] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<QuickCommand | null>(null);

  const q = useQuery({ queryKey: ["voice-quick"], queryFn: () => api.get<QuickCommand[]>("/api/voice/quick") });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["voice-quick"] });

  const add = useMutation({
    mutationFn: () => api.post("/api/voice/quick", { label: label.trim(), text: cmd.trim(), autosend }),
    onSuccess: () => {
      refresh();
      setOpen(false);
      toast.show("Comando rapido salvato");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const remove = useMutation({
    mutationFn: (c: QuickCommand) => api.delete(`/api/voice/quick/${c.id}`),
    onSuccess: () => {
      refresh();
      setToDelete(null);
      toast.show("Comando rapido eliminato");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const tap = (c: QuickCommand) => {
    api.post(`/api/voice/quick/${c.id}/use`, {}).then(refresh).catch(() => {});
    if (c.autosend) onRun(c.text);
    else onPrefill(c.text); // da completare (quantità, cliente…) e poi Invia
  };
  const start = () => {
    setLabel("");
    setCmd(draft.trim());
    setAutosend(true);
    setError(null);
    setOpen(true);
  };
  const submit = () => {
    if (!label.trim()) return setError("Dai un nome al pulsante");
    if (cmd.trim().length < 2) return setError("Scrivi il comando");
    add.mutate();
  };

  return (
    <View style={{ gap: spacing.xs }} testID="quick-commands">
      <Text style={styles.label}>Comandi rapidi · tieni premuto per eliminare</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
        {(q.data ?? []).map((c) => (
          <Pressable
            key={c.id}
            onPress={() => tap(c)}
            onLongPress={() => setToDelete(c)}
            disabled={disabled}
            style={({ pressed }) => [styles.chip, { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}
            accessibilityRole="button"
            accessibilityHint={c.autosend ? "Invia subito il comando" : "Prepara il comando da completare"}
            testID={`quick-cmd-${c.id}`}
          >
            <MaterialCommunityIcons name={c.icon as "lightning-bolt-outline"} size={18} color={colors.brandPrimary} />
            <Text style={styles.chipText}>{c.label}</Text>
            {!c.autosend ? <MaterialCommunityIcons name="pencil-outline" size={14} color={colors.muted} /> : null}
          </Pressable>
        ))}
        <Pressable onPress={start} disabled={disabled} style={[styles.chip, styles.addChip]} accessibilityRole="button" testID="quick-cmd-add">
          <MaterialCommunityIcons name="plus" size={18} color={colors.muted} />
          <Text style={[styles.chipText, { color: colors.muted }]}>Nuovo</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="quick-cmd-sheet">
            <Text style={styles.title}>Nuovo comando rapido</Text>
            <Input label="Nome del pulsante" testID="quick-cmd-label" value={label} onChangeText={(v) => { setLabel(v); setError(null); }} placeholder="Es. Carica filtri" maxLength={30} />
            <Input label="Comando" testID="quick-cmd-text" value={cmd} onChangeText={(v) => { setCmd(v); setError(null); }} placeholder="Es. Carica 10 filtri gasolio in magazzino" multiline />
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.chipText}>Invia subito</Text>
                <Text style={styles.sub}>{autosend ? "Un tocco e l'assistente risponde" : "Il comando viene scritto nella casella: lo completi e premi Invia"}</Text>
              </View>
              <Switch value={autosend} onValueChange={setAutosend} testID="quick-cmd-autosend" trackColor={{ true: colors.brandPrimary, false: colors.border }} />
            </View>
            {error ? (
              <Text style={styles.error} testID="quick-cmd-error">
                {error}
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setOpen(false)} testID="quick-cmd-cancel" style={{ flex: 1 }} />
              <Button label="Salva" icon="content-save" size="sm" onPress={submit} loading={add.isPending} testID="quick-cmd-save" style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <ConfirmDialog
        visible={!!toDelete}
        title="Eliminare il comando rapido?"
        message={toDelete ? `"${toDelete.label}" non comparirà più tra i comandi rapidi.` : ""}
        confirmLabel="Elimina"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
        loading={remove.isPending}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  row: { gap: spacing.sm, paddingVertical: 2 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.brandPrimary, backgroundColor: colors.surface },
  addChip: { borderStyle: "dashed", borderColor: colors.border },
  chipText: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  title: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "800", textTransform: "uppercase" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 440, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  error: { color: colors.error, fontSize: fontSizes.sm },
}));
