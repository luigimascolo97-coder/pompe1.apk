import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import type { Settings } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { Button, Header, Input, LoadingView, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

const EMPTY: Settings = { name: "", piva: "", cf: "", address: "", phone: "", email: "", iban: "", sdi: "", pec: "", hourly_cost: "" };

export default function OfficinaRoute() {
  return (
    <Protected>
      <OfficinaScreen />
    </Protected>
  );
}

function OfficinaScreen() {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [form, setForm] = useState<Settings>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const q = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });
  useEffect(() => {
    if (q.data) setForm({ ...EMPTY, ...q.data });
  }, [q.data]);

  const save = useMutation({
    mutationFn: () => api.put<Settings>("/api/settings", form),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      toast.show("Dati officina salvati");
      safeBack(router);
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Errore di salvataggio";
      setError(msg);
      toast.show(msg, "error");
    },
  });

  const set = (k: keyof Settings) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Screen testID="officina-screen">
      <Header title="Dati officina" subtitle="Usati in fatture e promemoria WhatsApp" onBack={() => safeBack(router)} />
      {q.isLoading ? (
        <LoadingView />
      ) : (
        <>
          <KeyboardAwareScrollView contentContainerStyle={styles.content} bottomOffset={90} keyboardShouldPersistTaps="handled">
            {!isAdmin ? <Text style={styles.hint}>Solo il titolare può modificare questi dati.</Text> : null}
            <Input label="Nome officina / Ragione sociale" testID="officina-input-nome" value={form.name} onChangeText={set("name")} editable={isAdmin} placeholder="Es. Diesel Service di Mario Bianchi" />
            <Input label="Partita IVA" testID="officina-input-piva" value={form.piva} onChangeText={set("piva")} editable={isAdmin} keyboardType="number-pad" placeholder="11 cifre" />
            <Input label="Codice fiscale" testID="officina-input-cf" value={form.cf} onChangeText={set("cf")} editable={isAdmin} autoCapitalize="characters" />
            <Input label="IBAN" testID="officina-input-iban" value={form.iban} onChangeText={set("iban")} editable={isAdmin} autoCapitalize="characters" placeholder="IT60 X054 2811 1010 0000 0123 456" />
            <Input label="Indirizzo" testID="officina-input-indirizzo" value={form.address} onChangeText={set("address")} editable={isAdmin} placeholder="Via, CAP, città" />
            <Input label="Telefono" testID="officina-input-telefono" value={form.phone} onChangeText={set("phone")} editable={isAdmin} keyboardType="phone-pad" />
            <Input label="Email" testID="officina-input-email" value={form.email} onChangeText={set("email")} editable={isAdmin} keyboardType="email-address" autoCapitalize="none" />
            <Input label="PEC" testID="officina-input-pec" value={form.pec} onChangeText={set("pec")} editable={isAdmin} keyboardType="email-address" autoCapitalize="none" />
            <Input label="Costo orario manodopera (€/ora, per il margine)" testID="officina-input-costo-orario" value={form.hourly_cost ?? ""} onChangeText={set("hourly_cost")} editable={isAdmin} keyboardType="decimal-pad" placeholder="Es. 35" />
            <Input label="Codice SDI" testID="officina-input-sdi" value={form.sdi} onChangeText={set("sdi")} editable={isAdmin} autoCapitalize="characters" placeholder="7 caratteri" />
            {error ? (
              <Text style={styles.error} testID="officina-error">
                {error}
              </Text>
            ) : null}
            <View style={{ height: 120 + insets.bottom }} />
          </KeyboardAwareScrollView>
          {isAdmin ? (
            <KeyboardStickyView style={[styles.sticky, { paddingBottom: insets.bottom + 8 }]} offset={{ closed: 0, opened: -12 }}>
              <Button label="Salva dati officina" onPress={() => { setError(null); save.mutate(); }} loading={save.isPending} full testID="officina-save-button" />
            </KeyboardStickyView>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.md },
  sticky: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: colors.surface },
  hint: { color: colors.warning, fontSize: fontSizes.sm },
  error: { color: colors.error, fontSize: fontSizes.sm },
}));
