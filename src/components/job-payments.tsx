// Incassi del lavoro: saldo completo con un tocco o acconto libero (importo, data, modalità, nota).
// Tutto salvato sul lavoro (telefono); contanti e portafogli creano anche il movimento in Cassa e portafogli.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { lab } from "@/src/lib/lab";
import { eur, fmtDate, parseImporto, todayStr } from "@/src/lib/format";
import type { Job, JobPayment } from "@/src/lib/types";
import { Badge, Button, Card, Chip, DateField, IconButton, Input } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes } from "@/src/theme";

const payId = () => `pay_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const VAT = 22;
const METHODS: [string, string][] = [["contanti", "Contanti"], ["portafoglio", "Portafogli"], ["bonifico", "Bonifico"], ["pos", "POS / Carta"], ["assegno", "Assegno"]];
const ACCOUNT: Record<string, "cassa" | "portafoglio"> = { contanti: "cassa", portafoglio: "portafoglio" };

// "Non da fatturare" = si incassa l'imponibile; altrimenti il totale IVA inclusa
export function jobDue(job: Pick<Job, "price" | "to_invoice" | "paid_amount">) {
  const net = r2(job.price ?? 0);
  const total = job.to_invoice === false ? net : r2(net * (1 + VAT / 100));
  const paid = r2(job.paid_amount ?? 0);
  const rest = Math.max(r2(total - paid), 0);
  const state: "none" | "da_incassare" | "parziale" | "incassato" = total <= 0 ? "none" : paid <= 0.005 ? "da_incassare" : rest > 0.005 ? "parziale" : "incassato";
  return { total, paid, rest, state, withVat: job.to_invoice !== false };
}
export const PAY_STATE = {
  da_incassare: { label: "Da incassare", tone: "warning" },
  parziale: { label: "Parziale", tone: "info" },
  incassato: { label: "Incassato", tone: "success" },
} as const;

export function JobPaymentsSection({ job }: { job: Job }) {
  const styles = useStyles();
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState<string | null>(todayStr());
  const [method, setMethod] = useState(() => lab<string>("payMethod"));
  const [armed, setArmed] = useState(false); // Lab: conferma prima del saldo al 100%
  const [note, setNote] = useState("");
  const due = jobDue(job);
  const payments = job.payments ?? [];

  const store = async (list: JobPayment[]) => {
    const paid_amount = r2(list.reduce((a, p) => a + p.amount, 0));
    const fresh = await api.patch<Job>(`/api/jobs/${job.id}`, { payments: list, paid_amount });
    qc.setQueryData(["job", job.id], (old: Job | undefined) => (old ? { ...old, ...fresh, payments: list, paid_amount } : old));
    qc.invalidateQueries();
  };

  const add = useMutation({
    mutationFn: async (p: { amount: number; method: string; date: string; note: string }) => {
      if (!(p.amount > 0)) throw new Error("Importo non valido");
      if (p.amount > due.rest + 0.005) throw new Error(`L'importo supera il residuo (${eur(due.rest)})`);
      let cash_move_id: string | null = null;
      const account = lab("payToCash") ? ACCOUNT[p.method] : undefined;
      if (account) {
        const m = await api.post<{ id: string }>("/api/cash/moves", { kind: "incasso", amount: p.amount, account, purpose: "officina", description: `Lavoro ${job.customer_name}${job.vehicle ? ` · ${job.vehicle}` : ""}`.slice(0, 190), date: p.date });
        cash_move_id = m?.id ?? null;
      }
      await store([...payments, { id: payId(), amount: r2(p.amount), date: p.date, method: p.method, note: p.note, cash_move_id }]);
      return p;
    },
    onSuccess: (p) => {
      toast.show(p.amount >= due.rest - 0.005 ? "Lavoro incassato" : `Acconto di ${eur(p.amount)} registrato`);
      setOpen(false);
      setAmount("");
      setNote("");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Registrazione non riuscita", "error"),
  });
  const remove = useMutation({
    mutationFn: async (p: JobPayment) => {
      if (p.cash_move_id) await api.delete(`/api/cash/moves/${p.cash_move_id}`).catch(() => null);
      await store(payments.filter((x) => x.id !== p.id));
    },
    onSuccess: () => toast.show("Incasso annullato"),
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  if (due.state === "none") {
    return (
      <View style={styles.section} testID="job-payments-section">
        <Text style={styles.sectionLabel}>Incassi</Text>
        <Text style={styles.sub}>Inserisci il prezzo del lavoro e salva per registrare acconti e saldo.</Text>
      </View>
    );
  }
  const st = PAY_STATE[due.state];
  const label = (m: string) => METHODS.find(([v]) => v === m)?.[1] ?? m;
  return (
    <View style={styles.section} testID="job-payments-section">
      <View style={styles.titleRow}>
        <Text style={styles.sectionLabel}>Incassi</Text>
        <Badge label={st.label} tone={st.tone} testID="job-pay-state" />
      </View>
      <Card style={{ gap: spacing.sm }}>
        <View style={styles.totals}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sub}>Totale lavoro{due.withVat ? " (IVA incl.)" : ""}</Text>
            <Text style={styles.value} testID="job-pay-total">{eur(due.total)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sub}>Incassato</Text>
            <Text style={styles.value} testID="job-pay-paid">{eur(due.paid)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sub}>Residuo</Text>
            <Text style={styles.value} testID="job-pay-rest">{eur(due.rest)}</Text>
          </View>
        </View>
        {payments.map((p) => (
          <View key={p.id} style={styles.line} testID={`job-pay-line-${p.id}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.lineName}>{eur(p.amount)} · {label(p.method)}</Text>
              <Text style={styles.sub}>
                {fmtDate(p.date)}
                {p.note ? ` · ${p.note}` : ""}
                {p.cash_move_id ? " · in Cassa" : ""}
              </Text>
            </View>
            <IconButton icon="close" tone="danger" onPress={() => remove.mutate(p)} testID={`job-pay-remove-${p.id}`} />
          </View>
        ))}
        {due.rest > 0.005 ? (
          <>
            <Text style={styles.sub}>Modalità</Text>
            <View style={styles.wrap}>
              {METHODS.map(([v, l]) => (
                <Chip key={v} label={l} selected={method === v} onPress={() => setMethod(v)} testID={`job-pay-method-${v}`} />
              ))}
            </View>
            {open ? (
              <>
                <Input label={`Importo acconto € (residuo ${eur(due.rest)})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0,00" testID="job-pay-amount" />
                <DateField label="Data" value={date} onChange={setDate} testID="job-pay-date" />
                <Input label="Nota" value={note} onChangeText={setNote} placeholder="Es. acconto alla consegna" testID="job-pay-note" />
                <View style={styles.row}>
                  <Button label="Annulla" variant="ghost" size="sm" onPress={() => setOpen(false)} style={{ flex: 1 }} testID="job-pay-cancel" />
                  <Button label="Registra acconto" icon="check" size="sm" loading={add.isPending} onPress={() => add.mutate({ amount: parseImporto(amount), method, date: date ?? todayStr(), note: note.trim() })} style={{ flex: 1 }} testID="job-pay-save" />
                </View>
              </>
            ) : (
              <View style={styles.row}>
                <Button label="Acconto" icon="cash-plus" variant="secondary" size="sm" onPress={() => setOpen(true)} style={{ flex: 1 }} testID="job-pay-partial" />
                <Button label={armed ? "Conferma saldo" : `Saldo ${eur(due.rest)}`} icon="check-all" size="sm" loading={add.isPending} onPress={() => (lab("confirmFull") && !armed ? setArmed(true) : add.mutate({ amount: due.rest, method, date: todayStr(), note: payments.length ? "Saldo" : "Saldo completo" }))} style={{ flex: 1 }} testID="job-pay-full" />
              </View>
            )}
            <Text style={styles.sub}>Contanti e Portafogli entrano anche in Cassa e portafogli.</Text>
          </>
        ) : null}
      </Card>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  section: { gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  sectionLabel: { color: c.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  totals: { flexDirection: "row", gap: spacing.sm },
  value: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg, color: c.onSurface },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderTopWidth: 1, borderTopColor: c.divider, paddingTop: spacing.xs },
  lineName: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  row: { flexDirection: "row", gap: spacing.sm },
}));
