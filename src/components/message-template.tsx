// Modello messaggio / riepilogo cliente: testo con intestazione officina e IBAN, da condividere al volo.

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Share, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { DEFAULT_TEMPLATE, fillTemplate, setPrefs, usePrefs } from "@/src/lib/prefs";
import type { Settings } from "@/src/lib/types";
import { Button, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, radius } from "@/src/theme";

export function useCustomerMessage(template?: string) {
  const { msgTemplate } = usePrefs();
  const tpl = template ?? msgTemplate;
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });
  return (v: { cliente?: string; mezzo?: string; lavoro?: string; importo?: string }) =>
    fillTemplate(tpl, { officina: settingsQ.data?.name ?? "", iban: settingsQ.data?.iban ?? "", telefono: settingsQ.data?.phone ?? "", cliente: "", mezzo: "", lavoro: "", importo: "", ...v });
}

export function MessageTemplateEditor() {
  const styles = useStyles();
  const toast = useToast();
  const { msgTemplate } = usePrefs();
  const [text, setText] = useState(msgTemplate);
  const build = useCustomerMessage(text); // anteprima e prova invio usano il testo che stai scrivendo
  const preview = fillTemplate(text, {});
  const sample = build({ cliente: "Az. Agricola Rossi", mezzo: "Fiat 880", lavoro: "Revisione pompa", importo: "330,00 €" });

  return (
    <View style={{ gap: spacing.sm }} testID="message-template">
      <Text style={styles.sub}>Campi automatici: {"{officina} {cliente} {mezzo} {lavoro} {importo} {iban} {telefono}"}</Text>
      <Input value={text} onChangeText={setText} multiline style={{ minHeight: 140, textAlignVertical: "top" }} testID="message-template-input" />
      <Text style={styles.label}>Anteprima</Text>
      <Text style={styles.preview} testID="message-template-preview">
        {preview ? sample : "—"}
      </Text>
      <View style={styles.row}>
        <Button label="Ripristina" variant="ghost" size="sm" onPress={() => setText(DEFAULT_TEMPLATE)} style={{ flex: 1 }} testID="message-template-reset" />
        <Button
          label="Salva"
          icon="check"
          size="sm"
          onPress={async () => {
            await setPrefs({ msgTemplate: text });
            toast.show("Modello messaggio salvato");
          }}
          style={{ flex: 1 }}
          testID="message-template-save"
        />
        <Button label="Prova invio" icon="share-variant" size="sm" variant="secondary" onPress={() => void Share.share({ message: sample })} style={{ flex: 1 }} testID="message-template-share" />
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", gap: spacing.sm },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  label: { color: c.onSurface, fontSize: fontSizes.sm, fontWeight: "700" },
  preview: { color: c.onSurface, fontSize: fontSizes.base, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
}));
