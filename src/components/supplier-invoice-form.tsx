// Campi della fattura fornitore (nuova o in modifica): imponibile, IVA e totale si completano a vicenda.

import { Text, View } from "react-native";

import { DateField, Input, SwitchRow } from "@/src/components/ui";
import { parseImporto } from "@/src/lib/format";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

export interface SinvForm {
  supplier: string;
  number: string;
  issue: string | null;
  due: string | null;
  taxable: string;
  vat: string;
  total: string;
  paid: boolean;
  notes: string;
}

export const emptySinvForm = (today: string): SinvForm => ({ supplier: "", number: "", issue: today, due: today, taxable: "", vat: "", total: "", paid: false, notes: "" });

const fmt = (n: number) => n.toFixed(2).replace(".", ",");
const num = (s: string) => (s.trim() ? parseImporto(s) : NaN);

export function SupplierInvoiceFields({ form, onChange }: { form: SinvForm; onChange: (f: SinvForm) => void }) {
  const styles = useStyles();
  const set = (patch: Partial<SinvForm>) => onChange({ ...form, ...patch });
  // scritti imponibile e IVA: totale automatico
  const setTaxVat = (patch: Partial<SinvForm>) => {
    const next = { ...form, ...patch };
    const t = num(next.taxable);
    const v = num(next.vat);
    if (!isNaN(t) && !isNaN(v)) next.total = fmt(t + v);
    onChange(next);
  };
  const vat22 = () => {
    const tot = num(form.total);
    if (isNaN(tot) || tot <= 0) return;
    const t = Math.round((tot / 1.22) * 100) / 100;
    set({ taxable: fmt(t), vat: fmt(tot - t) });
  };
  return (
    <View style={{ gap: spacing.lg }}>
      <Input label="Fornitore" value={form.supplier} onChangeText={(v) => set({ supplier: v })} placeholder="Es. Mattiello Parts" testID="sinv-input-supplier" />
      <Input label="Numero fattura" value={form.number} onChangeText={(v) => set({ number: v })} placeholder="Come sul documento" testID="sinv-input-number" />
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <DateField label="Data fattura" value={form.issue} onChange={(v) => set({ issue: v })} testID="sinv-input-issue" />
        </View>
        <View style={{ flex: 1 }}>
          <DateField label="Da pagare entro" value={form.due} onChange={(v) => set({ due: v })} testID="sinv-input-due" />
        </View>
      </View>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Input label="Imponibile €" value={form.taxable} onChangeText={(v) => setTaxVat({ taxable: v })} keyboardType="decimal-pad" placeholder="0,00" testID="sinv-input-taxable" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="IVA €" value={form.vat} onChangeText={(v) => setTaxVat({ vat: v })} keyboardType="decimal-pad" placeholder="0,00" testID="sinv-input-vat" />
        </View>
      </View>
      <Input label="Totale € (IVA inclusa)" value={form.total} onChangeText={(v) => set({ total: v })} onBlur={() => !form.taxable && vat22()} keyboardType="decimal-pad" placeholder="0,00" testID="sinv-input-total" />
      <Text style={styles.hint} onPress={vat22} testID="sinv-vat22">
        Hai solo il totale? Tocca qui per calcolare imponibile e IVA al 22%
      </Text>
      <SwitchRow label="Già pagata" value={form.paid} onChange={(v) => set({ paid: v })} testID="sinv-switch-paid" />
      <Input label="Note" value={form.notes} onChangeText={(v) => set({ notes: v })} placeholder="Facoltative" multiline testID="sinv-input-notes" />
    </View>
  );
}

// controlla i campi e prepara i valori da inviare
export function checkSinvForm(f: SinvForm): { error: string } | { values: Record<string, string> } {
  if (!f.supplier.trim()) return { error: "Indica il fornitore" };
  const tot = num(f.total);
  const t = num(f.taxable);
  const v = num(f.vat);
  if (isNaN(tot) || tot <= 0) return { error: "Inserisci il totale della fattura" };
  if (!isNaN(t) && !isNaN(v) && Math.abs(t + v - tot) > 0.02) return { error: "Imponibile + IVA non corrisponde al totale" };
  return {
    values: {
      supplier: f.supplier.trim(),
      number: f.number.trim(),
      issue_date: f.issue ?? "",
      due_date: f.due ?? "",
      taxable: isNaN(t) ? "" : String(t),
      vat: isNaN(v) ? "" : String(v),
      total: String(tot),
      paid: f.paid ? "true" : "false",
      notes: f.notes.trim(),
    },
  };
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", gap: spacing.md },
  hint: { color: c.brandPrimary, fontSize: fontSizes.sm, fontWeight: "600", marginTop: -spacing.sm },
}));
