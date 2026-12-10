// Impostazioni: PIN del telefono per entrare anche senza server.

import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { Button, Card, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { configurePin, hasPin, PIN_RE, pinSupported, removePin } from "@/src/lib/device-pin";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

export function PinCard() {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [active, setActive] = useState(false);
  const [editing, setEditing] = useState(false);
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    hasPin().then(setActive);
  }, []);

  const save = async () => {
    if (!PIN_RE.test(pin)) return setError("Il PIN deve avere 6 cifre");
    if (pin !== pin2) return setError("I due PIN non coincidono");
    try {
      await configurePin(pin);
      setActive(true);
      setEditing(false);
      setPin("");
      setPin2("");
      setError(null);
      toast.show("PIN attivato: all'apertura l'app lo chiederà");
    } catch (e) {
      setError(e instanceof Error ? e.message : "PIN non salvato");
    }
  };

  const remove = async () => {
    await removePin();
    setActive(false);
    toast.show("PIN rimosso");
  };

  return (
    <Card testID="pin-card">
      <View style={styles.row}>
        <MaterialCommunityIcons name={active ? "lock-check-outline" : "lock-open-outline"} size={24} color={active ? colors.brandPrimary : colors.muted} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name}>Accesso con PIN</Text>
          <Text style={styles.sub} testID="pin-status">
            {!pinSupported
              ? "Disponibile solo nell'app sul telefono (non dal browser)"
              : active
                ? "Attivo: all'apertura entri col PIN, anche senza rete"
                : "Proteggi l'apertura dell'app con un PIN di 6 cifre (funziona anche senza rete). Se lo dimentichi va reinstallata l'app."}
          </Text>
        </View>
      </View>
      {pinSupported && editing ? (
        <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
          <Input label="Nuovo PIN (6 cifre)" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} testID="pin-new-input" />
          <Input label="Ripeti PIN" value={pin2} onChangeText={(t) => setPin2(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} error={error} testID="pin-confirm-input" />
          <View style={styles.actions}>
            <Button label="Annulla" variant="ghost" size="sm" onPress={() => setEditing(false)} testID="pin-cancel" />
            <Button label="Salva PIN" size="sm" icon="check" onPress={save} testID="pin-save" />
          </View>
        </View>
      ) : pinSupported ? (
        <View style={[styles.actions, { marginTop: spacing.md }]}>
          {active ? <Button label="Rimuovi" variant="ghost" size="sm" onPress={remove} testID="pin-remove" /> : null}
          <Button label={active ? "Cambia PIN" : "Imposta PIN"} size="sm" icon="dialpad" onPress={() => setEditing(true)} testID="pin-setup" />
        </View>
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontSize: fontSizes.lg, fontWeight: "600", color: c.onSurface },
  sub: { fontSize: fontSizes.sm, color: c.muted },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm },
}));
