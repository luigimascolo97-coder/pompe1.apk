// Impostazioni Diesel AI: chiave Google Gemini (salvata solo sul telefono) e prova di collegamento.

import { useState } from "react";
import { Linking, Text, View } from "react-native";

import { Button, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { DEFAULT_GEMINI_MODEL, geminiGenerate } from "@/src/lib/gemini";
import { setPrefs, usePrefs } from "@/src/lib/prefs";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

export function GeminiSettings() {
  const styles = useStyles();
  const toast = useToast();
  const prefs = usePrefs();
  const [key, setKey] = useState(prefs.geminiKey);
  const [model, setModel] = useState(prefs.geminiModel);
  const [busy, setBusy] = useState(false);
  const fromBuild = !prefs.geminiKey && !!process.env.EXPO_PUBLIC_GEMINI_API_KEY;

  const save = async (test: boolean) => {
    await setPrefs({ geminiKey: key.trim(), geminiModel: model.trim() });
    if (!test) return toast.show("Impostazioni Diesel AI salvate");
    setBusy(true);
    try {
      await geminiGenerate([{ role: "user", parts: [{ text: "Rispondi solo: OK" }] }], "Rispondi in modo brevissimo.");
      toast.show("Google Gemini collegato: Diesel AI è pronto");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Prova non riuscita", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }} testID="gemini-settings">
      <Text style={styles.sub}>
        Diesel AI usa Google Gemini direttamente dal telefono (serve internet). La chiave resta solo su questo dispositivo.
        {fromBuild ? " Ora sto usando la chiave inserita nella build." : ""}
      </Text>
      <Input label="Chiave API Google Gemini" value={key} onChangeText={setKey} placeholder="AIza…" secureTextEntry autoCapitalize="none" autoCorrect={false} testID="gemini-key" />
      <Input label="Modello (facoltativo)" value={model} onChangeText={setModel} placeholder={DEFAULT_GEMINI_MODEL} autoCapitalize="none" autoCorrect={false} testID="gemini-model" />
      <View style={styles.row}>
        <Button label="Salva" icon="check" size="sm" onPress={() => void save(false)} style={{ flex: 1 }} testID="gemini-save" />
        <Button label="Salva e prova" icon="lan-connect" size="sm" variant="secondary" loading={busy} onPress={() => void save(true)} style={{ flex: 1 }} testID="gemini-test" />
      </View>
      <Text style={styles.link} onPress={() => void Linking.openURL("https://aistudio.google.com/app/apikey")} testID="gemini-get-key">
        Crea una chiave gratuita su Google AI Studio
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", gap: spacing.sm },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  link: { color: c.brandPrimary, fontSize: fontSizes.sm, fontWeight: "700", paddingVertical: 10 },
}));
