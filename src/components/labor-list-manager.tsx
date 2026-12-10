// Listino Lavorazioni Rapide: voci e prezzi base usati in "Arrivato sul posto".

import { useState } from "react";
import { Text, View } from "react-native";

import { Button, ConfirmDialog, IconButton, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { eur, parseImporto } from "@/src/lib/format";
import { addLaborType, deleteLaborType, restoreDefaultLabor, updateLaborType, useLaborTypes, type LaborType } from "@/src/local/labor-types";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

export function LaborListManager() {
  const styles = useStyles();
  const toast = useToast();
  const types = useLaborTypes();
  const [edit, setEdit] = useState<{ id: string | null; name: string; price: string } | null>(null);
  const [del, setDel] = useState<LaborType | null>(null);

  const save = async () => {
    if (!edit) return;
    const p = edit.price.trim() ? parseImporto(edit.price) : 0;
    if (!edit.name.trim()) return toast.show("Scrivi il nome della lavorazione", "error");
    if (isNaN(p) || p < 0) return toast.show("Prezzo non valido", "error");
    if (edit.id) await updateLaborType(edit.id, edit.name, p);
    else await addLaborType(edit.name, p);
    setEdit(null);
    toast.show("Listino lavorazioni aggiornato");
  };

  return (
    <View style={{ gap: spacing.sm }} testID="labor-manager">
      {types.map((t) =>
        edit?.id === t.id ? null : (
          <View key={t.id} style={styles.row} testID={`labor-row-${t.id}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{t.name}</Text>
              <Text style={styles.sub}>{eur(t.price)}</Text>
            </View>
            <IconButton icon="pencil-outline" onPress={() => setEdit({ id: t.id, name: t.name, price: t.price.toFixed(2).replace(".", ",") })} testID={`labor-edit-${t.id}`} />
            <IconButton icon="delete-outline" tone="danger" onPress={() => setDel(t)} testID={`labor-del-${t.id}`} />
          </View>
        ),
      )}
      {edit ? (
        <View style={{ gap: spacing.sm }} testID="labor-edit-form">
          <Input label="Nome lavorazione" value={edit.name} onChangeText={(v) => setEdit({ ...edit, name: v })} placeholder="Es. Revisione pompa rotativa" testID="labor-edit-name" />
          <Input label="Prezzo base (€)" value={edit.price} onChangeText={(v) => setEdit({ ...edit, price: v })} keyboardType="decimal-pad" placeholder="0,00" testID="labor-edit-price" />
          <View style={styles.row}>
            <Button label="Annulla" variant="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} testID="labor-edit-cancel" />
            <Button label="Salva" icon="check" onPress={() => void save()} style={{ flex: 1 }} testID="labor-edit-save" />
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          <Button label="Nuova lavorazione" icon="plus" size="sm" onPress={() => setEdit({ id: null, name: "", price: "" })} style={{ flex: 1 }} testID="labor-add" />
          <Button
            label="Ripristina voci base"
            icon="restore"
            size="sm"
            variant="secondary"
            onPress={async () => {
              const n = await restoreDefaultLabor();
              toast.show(n ? `${n} voci base ripristinate` : "Le voci base ci sono già");
            }}
            style={{ flex: 1 }}
            testID="labor-restore"
          />
        </View>
      )}
      <ConfirmDialog
        visible={!!del}
        title={`Eliminare "${del?.name ?? ""}"?`}
        message="Non comparirà più tra le scelte in Arrivato sul posto."
        confirmLabel="Elimina"
        onConfirm={async () => {
          if (del) await deleteLaborType(del.id);
          setDel(null);
        }}
        onCancel={() => setDel(null)}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
}));
