// Selettore del modello Gemini usato da Diesel AI (Pro, Flash, Flash-Lite o nome personalizzato). Scelta salvata sul telefono.
import { useState } from "react";
import { Text, View } from "react-native";

import { Button, Chip, Input } from "@/src/components/ui";
import { geminiModel } from "@/src/lib/gemini";
import { setPrefs, usePrefs } from "@/src/lib/prefs";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

export const GEMINI_MODELS: { id: string; label: string; hint: string }[] = [
  { id: "gemini-3.5-flash-lite", label: "3.5 Flash-Lite", hint: "il più veloce" },
  { id: "gemini-3.5-flash", label: "3.5 Flash", hint: "equilibrato" },
  { id: "gemini-3.1-pro-preview", label: "3.1 Pro", hint: "il più preciso, più lento" },
  { id: "gemini-2.5-pro", label: "2.5 Pro", hint: "preciso" },
  { id: "gemini-2.5-flash", label: "2.5 Flash", hint: "veloce" },
  { id: "gemini-2.5-flash-lite", label: "2.5 Flash-Lite", hint: "leggero" },
];

export function GeminiModelPicker({ onPicked }: { onPicked?: (id: string) => void }) {
  const styles = useStyles();
  usePrefs(); // si aggiorna quando cambia la scelta
  const current = geminiModel();
  const known = GEMINI_MODELS.find((m) => m.id === current);
  const [custom, setCustom] = useState(known ? "" : current);
  const pick = async (id: string) => {
    await setPrefs({ geminiModel: id, geminiModelPicked: true });
    onPicked?.(id);
  };
  return (
    <View style={{ gap: spacing.sm }} testID="gemini-model-picker">
      <Text style={styles.label}>Modello Gemini</Text>
      <View style={styles.wrap}>
        {GEMINI_MODELS.map((m) => (
          <Chip key={m.id} label={m.label} selected={current === m.id} onPress={() => void pick(m.id)} testID={`gemini-model-${m.id}`} />
        ))}
      </View>
      <Text style={styles.sub} testID="gemini-model-current">
        In uso: {current}
        {known ? ` · ${known.hint}` : " · personalizzato"}
      </Text>
      <View style={styles.row}>
        <Input value={custom} onChangeText={setCustom} placeholder="Altro modello (es. gemini-pro-latest)" autoCapitalize="none" autoCorrect={false} style={{ flex: 1 }} testID="gemini-model-custom" />
        <Button label="Usa" size="sm" variant="secondary" disabled={!custom.trim()} onPress={() => void pick(custom.trim())} testID="gemini-model-custom-use" />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  label: { color: c.muted, fontSize: fontSizes.sm, fontWeight: "600" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  sub: { color: c.muted, fontSize: fontSizes.sm },
}));
