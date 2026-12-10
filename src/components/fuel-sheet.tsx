// Rifornimento del furgone (gasolio): importo, litri e prezzo al litro si calcolano a vicenda; nuovo o modifica dallo storico.

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/lib/api";
import { parseImporto, todayStr } from "@/src/lib/format";
import { Button, DateField, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export interface FuelEntry {
  id: string;
  amount: number;
  date: string;
  km: number | null;
  liters: number | null;
  price_per_liter?: number | null;
  notes: string;
}

type F = "amount" | "liters" | "price";
const num = (s: string) => (s.trim() ? parseImporto(s) : NaN);
const ok = (n: number) => !isNaN(n) && n > 0;
const txt = (n: number, d: number) => n.toFixed(d).replace(".", ",");

// il campo calcolato è quello non toccato da più tempo (se vuoto o già calcolato): mai sovrascrivere un valore scritto a mano
export function recompute(vals: Record<F, string>, order: F[], auto: F | null): { vals: Record<F, string>; auto: F | null } {
  const target = order[2];
  if (vals[target].trim() && auto !== target) return { vals, auto };
  const a = num(vals.amount);
  const l = num(vals.liters);
  const p = num(vals.price);
  let v = "";
  if (target === "price" && ok(a) && ok(l)) v = txt(a / l, 3);
  if (target === "liters" && ok(a) && ok(p)) v = txt(a / p, 2);
  if (target === "amount" && ok(l) && ok(p)) v = txt(l * p, 2);
  if (!v) return auto === target ? { vals: { ...vals, [target]: "" }, auto: null } : { vals, auto };
  return { vals: { ...vals, [target]: v }, auto: target };
}

export function FuelSheet({ vehicleId, visible, onClose, onHistory, entry }: { vehicleId: string; visible: boolean; onClose: () => void; onHistory: () => void; entry?: FuelEntry | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const [date, setDate] = useState<string | null>(todayStr());
  const [vals, setVals] = useState<Record<F, string>>({ amount: "", liters: "", price: "" });
  const [order, setOrder] = useState<F[]>(["amount", "liters", "price"]); // più recente per primo
  const [auto, setAuto] = useState<F | null>(null);
  const [km, setKm] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // apertura: valori della voce da modificare, oppure modulo vuoto
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = visible ? (entry?.id ?? "new") : null;
  if (key !== openedFor) {
    setOpenedFor(key);
    if (key) {
      const p = entry ? (entry.price_per_liter ?? (entry.liters ? entry.amount / entry.liters : null)) : null;
      setVals({ amount: entry ? txt(entry.amount, 2) : "", liters: entry?.liters ? txt(entry.liters, 2) : "", price: p ? txt(p, 3) : "" });
      // prezzo salvato uguale a importo ÷ litri: resta "calcolato" e si aggiorna se cambi litri o importo
      const derived = entry?.liters ? entry.amount / entry.liters : null;
      setAuto(entry && p && (!entry.price_per_liter || (derived && Math.abs(entry.price_per_liter - derived) < 0.0006)) ? "price" : null);
      setOrder(["amount", "liters", "price"]);
      setDate(entry?.date ?? todayStr());
      setKm(entry?.km ? String(entry.km) : "");
      setNotes(entry?.notes ?? "");
      setError(null);
    }
  }

  const change = (f: F, v: string) => {
    const nextOrder: F[] = [f, ...order.filter((x) => x !== f)];
    const r = recompute({ ...vals, [f]: v }, nextOrder, auto === f ? null : auto); // il campo che stai scrivendo diventa tuo
    setOrder(nextOrder);
    setVals(r.vals);
    setAuto(r.auto);
  };

  const [confirmDel, setConfirmDel] = useState(false);
  const remove = async () => {
    if (!entry) return;
    setBusy(true);
    try {
      await api.delete(`/api/vehicles/${vehicleId}/costs/${entry.id}`);
      await Promise.all([qc.invalidateQueries({ queryKey: ["vehicle-costs"] }), qc.invalidateQueries({ queryKey: ["fuel"] })]);
      toast.show("Rifornimento eliminato");
      setConfirmDel(false);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Eliminazione non riuscita");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const a = num(vals.amount);
    const l = vals.liters.trim() ? num(vals.liters) : null;
    const p = vals.price.trim() ? num(vals.price) : null;
    const k = km.trim() ? parseInt(km.replace(/\D/g, ""), 10) : null;
    if (!ok(a)) return setError("Inserisci l'importo");
    if (l !== null && !ok(l)) return setError("Litri non validi");
    if (p !== null && !ok(p)) return setError("Prezzo al litro non valido");
    setError(null);
    setBusy(true);
    try {
      const body = { kind: "carburante", amount: a, date: date ?? todayStr(), liters: l, price_per_liter: p, km: k, notes: notes.trim() };
      if (entry) await api.patch(`/api/vehicles/${vehicleId}/costs/${entry.id}`, body);
      else await api.post(`/api/vehicles/${vehicleId}/costs`, body);
      await Promise.all([qc.invalidateQueries({ queryKey: ["vehicle-costs"] }), qc.invalidateQueries({ queryKey: ["fuel"] })]);
      toast.show(entry ? "Rifornimento aggiornato" : "Rifornimento salvato");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Salvataggio non riuscito");
    } finally {
      setBusy(false);
    }
  };

  const hint = (f: F) => (auto === f ? "calcolato" : undefined);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]} testID="fuel-sheet">
        <KeyboardAwareScrollView contentContainerStyle={{ gap: spacing.md }} keyboardShouldPersistTaps="handled" bottomOffset={20}>
          <View style={styles.headRow}>
            <Text style={styles.title}>{entry ? "Modifica rifornimento" : "Gasolio / rifornimento"}</Text>
            {!entry ? (
              <Text style={[styles.link, { color: colors.brandPrimary }]} onPress={onHistory} testID="fuel-history-link">
                Storico
              </Text>
            ) : null}
          </View>
          <Text style={styles.sub}>Scrivi due valori tra importo, litri e €/litro: il terzo si calcola da solo (virgola o punto).</Text>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Input label={`Importo €${hint("amount") ? " · calcolato" : ""}`} value={vals.amount} onChangeText={(v) => change("amount", v)} keyboardType="decimal-pad" placeholder="0,00" style={{ height: 56 }} testID="fuel-amount" autoFocus={!entry} />
            </View>
            <View style={{ flex: 1 }}>
              <Input label={`Litri${hint("liters") ? " · calcolato" : ""}`} value={vals.liters} onChangeText={(v) => change("liters", v)} keyboardType="decimal-pad" placeholder="0,00" style={{ height: 56 }} testID="fuel-liters" />
            </View>
            <View style={{ flex: 1 }}>
              <Input label={`€/litro${hint("price") ? " · calcolato" : ""}`} value={vals.price} onChangeText={(v) => change("price", v)} keyboardType="decimal-pad" placeholder="0,000" style={{ height: 56 }} testID="fuel-price" />
            </View>
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Input label="Km furgone" value={km} onChangeText={setKm} keyboardType="number-pad" placeholder="facoltativo" testID="fuel-km" />
            </View>
            <View style={{ flex: 1 }}>
              <DateField label="Data" value={date} onChange={setDate} testID="fuel-date" />
            </View>
          </View>
          <Input label="Note" value={notes} onChangeText={setNotes} placeholder="Es. distributore, pieno" testID="fuel-notes" />
          {error ? <Text style={{ color: colors.error, fontSize: fontSizes.sm }} testID="fuel-error">{error}</Text> : null}
          <Button label={entry ? "Salva modifiche" : "Salva rifornimento"} icon="gas-station" onPress={save} loading={busy} full testID="fuel-save" />
          {entry ? (
            confirmDel ? (
              <View style={styles.row}>
                <Button label="Annulla" variant="ghost" onPress={() => setConfirmDel(false)} style={{ flex: 1 }} testID="fuel-delete-cancel" />
                <Button label="Sì, elimina" icon="delete" variant="danger" onPress={() => void remove()} loading={busy} style={{ flex: 1 }} testID="fuel-delete-confirm" />
              </View>
            ) : (
              <Button label="Elimina rifornimento" icon="delete-outline" variant="ghost" onPress={() => setConfirmDel(true)} full testID="fuel-delete" />
            )
          ) : null}
        </KeyboardAwareScrollView>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { backgroundColor: c.surfaceSecondary, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, maxHeight: "88%" },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: fonts.displayBold, fontSize: 22, color: c.onSurface },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  link: { fontSize: fontSizes.base, fontWeight: "700", paddingHorizontal: spacing.md, paddingVertical: 12, minHeight: 44 },
  row: { flexDirection: "row", gap: spacing.md },
}));
