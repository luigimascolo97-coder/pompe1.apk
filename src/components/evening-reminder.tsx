// Promemoria fine giornata in Home: dopo l'orario scelto ricorda lavori in sospeso, pezzi da rimettere nel furgone e cassa.

import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";

import { usePrefs } from "@/src/lib/prefs";
import { getRestock } from "@/src/local/field";
import { storage } from "@/src/utils/storage";
import { Button, Card, IconButton, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

const SEEN = "evening_reminder_seen";
const today = () => {
  const d = new Date(); // giorno locale (non UTC)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function EveningReminder({ sospesi, cashDue }: { sospesi: number; cashDue: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { reminderOn, reminderTime } = usePrefs();
  const [restock, setRestock] = useState(0);
  const [seen, setSeen] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      void getRestock().then((r) => setRestock(r.length));
      void storage.getItem(SEEN, "").then((v) => setSeen(String(v)));
    }, []),
  );

  const [h, m] = reminderTime.split(":").map((x) => parseInt(x, 10));
  const now = new Date();
  const due = now.getHours() * 60 + now.getMinutes() >= (h || 0) * 60 + (m || 0);
  if (!reminderOn || !due || seen === null || seen === today() || (!sospesi && !restock && !cashDue)) return null;

  const close = async () => {
    await storage.setItem(SEEN, today() as never);
    setSeen(today());
  };
  return (
    <Card style={{ gap: spacing.sm, borderColor: colors.brandPrimary }} testID="evening-reminder">
      <View style={styles.row}>
        <MaterialCommunityIcons name="weather-night" size={24} color={colors.brandPrimary} />
        <Text style={styles.title}>Fine giornata: controlla prima di chiudere</Text>
        <IconButton icon="close" onPress={() => void close()} testID="evening-reminder-close" />
      </View>
      {sospesi ? <Text style={styles.sub}>• {sospesi} lavori in sospeso</Text> : null}
      {restock ? <Text style={styles.sub}>• {restock} pezzi da rimettere nel furgone</Text> : null}
      {cashDue ? <Text style={styles.sub}>• Cassa: {cashDue} cose da sistemare</Text> : null}
      <View style={styles.row}>
        <Button label="Lavori sul campo" size="sm" variant="secondary" onPress={() => router.push("/campo")} style={{ flex: 1 }} testID="evening-reminder-campo" />
        <Button label="Cassa" size="sm" variant="secondary" onPress={() => router.push("/cassa")} style={{ flex: 1 }} testID="evening-reminder-cassa" />
      </View>
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flex: 1, color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.onSurface, fontSize: fontSizes.base },
}));
