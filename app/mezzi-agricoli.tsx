// Archivio trattori e mezzi agricoli (sul telefono): modello, targa/matricola, pompa/impianto, note.

import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { deleteTractor, myTractors, upsertTractor, type Tractor } from "@/src/local/tractors";
import { safeBack } from "@/src/navigation";
import { Button, Card, Header, IconButton, Input, SectionTitle } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

const EMPTY = { name: "", plate: "", pump: "", notes: "" };

export default function MezziAgricoliRoute() {
  return (
    <Protected>
      <MezziAgricoli />
    </Protected>
  );
}

function MezziAgricoli() {
  const styles = useStyles();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<Tractor[]>([]);
  const [form, setForm] = useState<typeof EMPTY & { id?: string }>(EMPTY);
  const reload = useCallback(() => void myTractors().then(setList), []);
  useFocusEffect(reload);

  const save = async () => {
    if (form.name.trim().length < 2) return toast.show("Scrivi il modello del mezzo", "error");
    await upsertTractor({ ...form, name: form.name.trim(), plate: form.plate.trim(), pump: form.pump.trim(), notes: form.notes.trim() });
    toast.show(form.id ? "Mezzo aggiornato" : "Mezzo salvato");
    setForm(EMPTY);
    reload();
  };

  return (
    <View style={styles.screen} testID="mezzi-screen">
      <Header title="Trattori e mezzi" subtitle={`${list.length} salvati · modelli diffusi già inclusi`} onBack={() => safeBack(router)} />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 40 }} bottomOffset={40} keyboardShouldPersistTaps="handled">
        <View style={styles.wide}>
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.title}>{form.id ? "Modifica mezzo" : "Nuovo mezzo"}</Text>
            <Input value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="Modello (es. Fiat 880 DT)" testID="mezzi-name" />
            <Input value={form.plate} onChangeText={(plate) => setForm({ ...form, plate })} placeholder="Targa o matricola" autoCapitalize="characters" testID="mezzi-plate" />
            <Input value={form.pump} onChangeText={(pump) => setForm({ ...form, pump })} placeholder="Pompa / impianto (es. Bosch VE, in linea)" testID="mezzi-pump" />
            <Input value={form.notes} onChangeText={(notes) => setForm({ ...form, notes })} placeholder="Note" multiline testID="mezzi-notes" />
            <View style={styles.row}>
              {form.id ? <Button label="Annulla" variant="ghost" onPress={() => setForm(EMPTY)} style={{ flex: 1 }} testID="mezzi-cancel" /> : null}
              <Button label="Salva" icon="check" onPress={save} style={{ flex: 1 }} testID="mezzi-save" />
            </View>
          </Card>
          <SectionTitle>I tuoi mezzi</SectionTitle>
          {list.length === 0 ? <Text style={styles.sub}>Ancora nessuno: ogni mezzo scritto in un intervento viene salvato qui da solo.</Text> : null}
          {list.map((t) => (
            <Card key={t.id} testID={`mezzi-item-${t.id}`}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{t.name}</Text>
                  <Text style={styles.sub}>{[t.plate, t.pump, t.notes].filter(Boolean).join(" · ") || "—"}</Text>
                </View>
                <IconButton icon="pencil" onPress={() => setForm({ id: t.id, name: t.name, plate: t.plate, pump: t.pump, notes: t.notes })} testID={`mezzi-edit-${t.id}`} />
                <IconButton icon="delete-outline" onPress={async () => { await deleteTractor(t.id); reload(); }} testID={`mezzi-delete-${t.id}`} tone="danger" />
              </View>
            </Card>
          ))}
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  wide: { width: "100%", maxWidth: 760, alignSelf: "center", gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
}));
