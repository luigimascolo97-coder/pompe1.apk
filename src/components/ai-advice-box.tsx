// Pulsante "Analizza / Chiedi consigli a Diesel AI" con risposta in riquadro e lettura ad alta voce (se attiva).
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { askAdvice, speakText, stopSpeaking } from "@/src/lib/ai-advice";
import { setPrefs, usePrefs } from "@/src/lib/prefs";
import { AiMarkdown } from "@/src/components/ai-markdown";
import { Button, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, radius, spacing, fontSizes, useTheme } from "@/src/theme";

export function AiAdviceBox({ label, topic, data, testID }: { label: string; topic: string; data: () => unknown | Promise<unknown>; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { aiVoice } = usePrefs();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => () => void stopSpeaking(), []);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await askAdvice(topic, await data());
      setText(r);
      if (aiVoice) speakText(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Diesel AI non disponibile");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.row}>
        <Button label={label} icon="robot-outline" variant="secondary" size="sm" onPress={run} loading={busy} style={{ flex: 1 }} testID={testID} />
        <Pressable
          onPress={() => {
            if (aiVoice) stopSpeaking();
            void setPrefs({ aiVoice: !aiVoice });
          }}
          style={[styles.voice, { borderColor: aiVoice ? colors.brandPrimary : colors.border }]}
          accessibilityRole="switch"
          accessibilityState={{ checked: aiVoice }}
          accessibilityLabel="Leggi ad alta voce"
          testID={`${testID}-voice`}
        >
          <MaterialCommunityIcons name={aiVoice ? "volume-high" : "volume-off"} size={22} color={aiVoice ? colors.brandPrimary : colors.muted} />
        </Pressable>
      </View>
      {err ? <Text style={[styles.sub, { color: colors.error }]}>{err}</Text> : null}
      {text ? (
        <View style={styles.box} testID={`${testID}-result`}>
          <AiMarkdown text={text} />
          {aiVoice ? <Button label="Rileggi" icon="replay" variant="ghost" size="sm" onPress={() => speakText(text)} testID={`${testID}-replay`} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  voice: { width: 44, height: 44, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  box: { padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, gap: spacing.sm },
  sub: { fontSize: fontSizes.sm },
}));
