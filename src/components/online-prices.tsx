// Prezzi online: apre il catalogo Mattiello Parts o una ricerca Google del codice.

import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Linking, Text, View } from "react-native";

import { Button, Card, Input } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

const MATTIELLO = "https://new.ecommerce.mattielloparts.it/";

async function open(url: string) {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await Linking.openURL(url);
  }
}

export function OnlinePrices() {
  const styles = useStyles();
  const [code, setCode] = useState("");
  const q = code.trim();
  return (
    <Card style={{ gap: spacing.sm }} testID="online-prices-card">
      <Text style={styles.title}>Prezzi online</Text>
      <Text style={styles.sub}>Apri il sito del fornitore o cerca un codice su Google per vedere i prezzi.</Text>
      <Button label="Mattiello Parts" icon="web" variant="secondary" onPress={() => open(MATTIELLO)} testID="open-mattiello" />
      <Input placeholder="Codice o ricambio (es. 0 445 110 071)" value={code} onChangeText={setCode} autoCapitalize="characters" returnKeyType="search" onSubmitEditing={() => q && open(`https://www.google.com/search?q=${encodeURIComponent(`${q} prezzo`)}`)} testID="online-code-input" />
      <View style={styles.row}>
        <Button label="Cerca su Google" icon="google" size="sm" disabled={!q} onPress={() => open(`https://www.google.com/search?q=${encodeURIComponent(`${q} prezzo`)}`)} testID="google-search" style={{ flex: 1 }} />
        <Button label="Su Mattiello" icon="magnify" size="sm" variant="secondary" disabled={!q} onPress={() => open(`https://www.google.com/search?q=${encodeURIComponent(`site:mattielloparts.it ${q}`)}`)} testID="google-mattiello" style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  title: { fontSize: fontSizes.lg, fontWeight: "700", color: c.onSurface },
  sub: { fontSize: fontSizes.sm, color: c.muted },
  row: { flexDirection: "row", gap: spacing.sm },
}));
