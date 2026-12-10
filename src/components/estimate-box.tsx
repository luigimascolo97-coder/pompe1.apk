// Previsione importo consigliato: voce di lavorazione scelta a ogni intervento (o 0 €) + ricambi dal furgone.

import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Button, ConfirmDialog, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { eur, parseImporto } from "@/src/lib/format";
import { addLaborType, deleteLaborType, setLaborPrice, useLaborTypes, type LaborType } from "@/src/local/labor-types";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export type EstimateLine = { name: string; quantity: number; unit: number };
const toText = (n: number) => n.toFixed(2).replace(".", ",");

export type LaborPick = { id: string; price: string }; // voce scelta + prezzo per questo intervento

const num = (s: string | undefined) => {
  const n = s?.trim() ? parseImporto(s) : 0;
  return isNaN(n) || n < 0 ? 0 : n;
};

export function estimateTotal(picks: LaborPick[], lines: EstimateLine[]) {
  const labor = picks.reduce((s, x) => s + num(x.price), 0);
  const parts = lines.reduce((s, x) => s + x.quantity * x.unit, 0);
  return { labor, parts, total: Math.round((labor + parts) * 100) / 100 };
}

type Props = {
  picks: LaborPick[]; // voci selezionate (anche più di una; nessuna = 0 €)
  lines: EstimateLine[];
  onChange: (picks: LaborPick[]) => void;
  onUse: (amount: string) => void;
};

export function EstimateBox({ picks, lines, onChange, onUse }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const types = useLaborTypes();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [toDelete, setToDelete] = useState<LaborType | null>(null);

  const active = picks.map((p) => ({ p, t: types.find((x) => x.id === p.id) })).filter((x): x is { p: LaborPick; t: LaborType } => !!x.t);
  const t = estimateTotal(active.map((x) => x.p), lines);
  const missing = lines.filter((x) => !x.unit).length;

  const toggle = (x: LaborType) =>
    picks.some((p) => p.id === x.id) ? onChange(picks.filter((p) => p.id !== x.id)) : onChange([...picks, { id: x.id, price: toText(x.price) }]);
  const setPrice = (id: string, price: string) => onChange(picks.map((p) => (p.id === id ? { ...p, price } : p)));
  const saveNew = async () => {
    const p = newPrice.trim() ? parseImporto(newPrice) : 0;
    if (!newName.trim()) return toast.show("Scrivi il nome del lavoro", "error");
    if (isNaN(p) || p < 0) return toast.show("Prezzo non valido", "error");
    const x = await addLaborType(newName, p);
    onChange([...picks.filter((q) => q.id !== x.id), { id: x.id, price: toText(p) }]);
    setAdding(false);
    setNewName("");
    setNewPrice("");
    toast.show(`"${x.name}" salvato per i prossimi lavori`);
  };

  return (
    <View style={styles.box} testID="estimate-box">
      <Text style={styles.title}>Previsione importo consigliato</Text>
      <Text style={styles.sub}>Lavorazioni (puoi sceglierne più di una; tieni premuto per eliminare)</Text>
      <View style={styles.chips}>
        {types.map((x) => {
          const on = picks.some((p) => p.id === x.id);
          return (
            <Pressable
              key={x.id}
              onPress={() => toggle(x)}
              onLongPress={() => setToDelete(x)}
              style={[styles.chip, on && { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary }]}
              testID={`labor-type-${x.id}`}
              accessibilityState={{ selected: on }}
            >
              <View style={styles.chipHead}>
                <MaterialCommunityIcons name={on ? "checkbox-marked" : "checkbox-blank-outline"} size={20} color={on ? colors.onBrandPrimary : colors.muted} />
                <Text style={[styles.chipText, on && { color: colors.onBrandPrimary }]}>{x.name}</Text>
              </View>
              <Text style={[styles.chipPrice, on && { color: colors.onBrandPrimary }]}>{eur(x.price)}</Text>
            </Pressable>
          );
        })}
        <Pressable onPress={() => setAdding((v) => !v)} style={[styles.chip, styles.addChip]} testID="labor-type-add">
          <MaterialCommunityIcons name={adding ? "close" : "plus"} size={20} color={colors.brandPrimary} />
          <Text style={[styles.chipText, { color: colors.brandPrimary }]}>{adding ? "Chiudi" : "Nuovo lavoro"}</Text>
        </Pressable>
      </View>

      {adding ? (
        <View style={styles.addForm} testID="labor-type-form">
          <Input value={newName} onChangeText={setNewName} placeholder="Nome (es. Revisione pompa rotativa)" testID="labor-type-name" />
          <Input value={newPrice} onChangeText={setNewPrice} keyboardType="decimal-pad" placeholder="Prezzo base previsto (€)" testID="labor-type-price" />
          <Button label="Salva e usa" icon="content-save" onPress={() => void saveNew()} testID="labor-type-save" />
        </View>
      ) : null}

      {active.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={styles.label}>Prezzi per questo intervento</Text>
          {active.map(({ p, t: lt }) => {
            const v = num(p.price);
            return (
              <View key={p.id} style={{ gap: 2 }} testID={`labor-pick-${p.id}`}>
                <View style={styles.row}>
                  <Text style={styles.label} numberOfLines={1}>{lt.name}</Text>
                  <Input value={p.price} onChangeText={(x) => setPrice(p.id, x)} keyboardType="decimal-pad" placeholder="0,00" style={{ height: 48, width: 130 }} testID={`labor-price-${p.id}`} />
                </View>
                {p.price.trim() && Math.abs(v - lt.price) > 0.001 ? (
                  <Pressable
                    onPress={async () => {
                      await setLaborPrice(lt.id, v);
                      toast.show(`Nuovo prezzo di "${lt.name}" salvato`);
                    }}
                    style={styles.link}
                    testID={`labor-save-price-${p.id}`}
                  >
                    <Text style={[styles.sub, { color: colors.brandPrimary, fontWeight: "700" }]}>Usa {eur(v)} anche per i prossimi lavori</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.sub}>Nessuna lavorazione scelta: manodopera 0 €</Text>
      )}

      <View style={styles.summary} testID="estimate-summary">
        <View style={styles.row}>
          <Text style={styles.label}>
            Lavorazioni selezionate{active.length > 1 ? `: ${active.map((x) => eur(num(x.p.price))).join(" + ")}` : active.length ? `: ${active[0].t.name}` : ""}
          </Text>
          <Text style={styles.value} testID="estimate-labor-value">{eur(t.labor)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>+ Ricambi dal furgone ({lines.reduce((s, x) => s + x.quantity, 0)} pz)</Text>
          <Text style={styles.value} testID="estimate-parts-value">{eur(t.parts)}</Text>
        </View>
        {lines.map((x, i) => (
          <Text key={i} style={styles.sub} numberOfLines={1}>
            {x.quantity} × {x.name} {x.unit ? `· ${eur(x.unit)} = ${eur(x.quantity * x.unit)}` : "· prezzo non impostato"}
          </Text>
        ))}
        {missing ? <Text style={[styles.sub, { color: colors.warning }]}>{missing} pezzi senza prezzo di vendita in magazzino</Text> : null}
        <View style={[styles.row, styles.totalRow]}>
          <Text style={styles.totalLabel}>= Totale consigliato</Text>
          <Text style={styles.total} testID="estimate-total">{eur(t.total)}</Text>
        </View>
      </View>
      <Button label="Usa importo consigliato" icon="content-copy" onPress={() => onUse(toText(t.total))} disabled={!t.total} testID="estimate-use" />

      <ConfirmDialog
        visible={!!toDelete}
        title={`Eliminare "${toDelete?.name ?? ""}"?`}
        message="Il tipo di lavoro non comparirà più tra le scelte rapide."
        confirmLabel="Elimina"
        onConfirm={async () => {
          if (toDelete) {
            await deleteLaborType(toDelete.id);
            if (picks.some((p) => p.id === toDelete.id)) onChange(picks.filter((p) => p.id !== toDelete.id));
          }
          setToDelete(null);
        }}
        onCancel={() => setToDelete(null)}
      />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderWidth: 2, borderColor: c.brandPrimary, backgroundColor: c.surfaceTertiary },
  title: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg, color: c.onSurface },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.md, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surfaceSecondary, justifyContent: "center" },
  addChip: { flexDirection: "row", alignItems: "center", gap: 6, borderStyle: "dashed", borderColor: c.brandPrimary },
  chipHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  summary: { gap: spacing.sm },
  chipText: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  chipPrice: { color: c.muted, fontSize: fontSizes.sm },
  addForm: { gap: spacing.sm },
  link: { minHeight: 44, justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  label: { flex: 1, color: c.onSurface, fontSize: fontSizes.base },
  value: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  totalRow: { borderTopWidth: 1, borderTopColor: c.divider, paddingTop: spacing.sm },
  totalLabel: { flex: 1, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, color: c.onSurface },
  total: { fontFamily: fonts.displayBold, fontSize: 28, color: c.brandPrimary },
}));
