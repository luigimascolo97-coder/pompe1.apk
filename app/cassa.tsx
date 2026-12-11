// Cassa officina e portafogli personale: piccole spese del giorno, incassi, promemoria e ribilanciamento serale.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, fmtDate, parseImporto, todayStr } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import { Button, Card, DateField, ErrorBanner, Header, IconButton, Input, LoadingView, MaterialCommunityIcons, SectionTitle } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

type Account = "portafoglio" | "cassa";
interface Move {
  id: string;
  kind: "spesa" | "incasso" | "giroconto_in" | "giroconto_out";
  amount: number;
  account: Account;
  purpose: "officina" | "personale";
  description: string;
  date: string;
}
interface Reminder {
  id: string;
  text: string;
  due_date: string | null;
  amount: number | null;
  due: boolean;
}
export interface CashOverview {
  portafoglio: number;
  cassa: number;
  proposal: { amount: number; direction: string; text: string } | null;
  today: { spese: number; incassi: number };
  moves: Move[];
  reminders: Reminder[];
}

export default function CassaRoute() {
  return (
    <Protected>
      <Cassa />
    </Protected>
  );
}

function Seg<T extends string>({ value, options, onChange, testID }: { value: T; options: [T, string][]; onChange: (v: T) => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.seg} testID={testID}>
      {options.map(([v, l]) => (
        <Pressable key={v} onPress={() => onChange(v)} style={[styles.segItem, value === v && { backgroundColor: colors.brandPrimary }]} testID={`${testID}-${v}`}>
          <Text style={[styles.segText, { color: value === v ? colors.onBrandPrimary : colors.onSurfaceSecondary }]}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Cassa() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<"spesa" | "incasso">("spesa");
  const [account, setAccount] = useState<Account>("portafoglio");
  const [purpose, setPurpose] = useState<"officina" | "personale">("officina");
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [remText, setRemText] = useState("");
  const [remDate, setRemDate] = useState<string | null>(todayStr());
  const [opening, setOpening] = useState<{ p: string; c: string } | null>(null);

  const q = useQuery({ queryKey: ["cash"], queryFn: () => api.get<CashOverview>("/api/cash") });
  const refresh = (d?: CashOverview) => {
    if (d) qc.setQueryData(["cash"], d);
    qc.invalidateQueries({ queryKey: ["cash"] });
  };
  const onErr = (e: unknown) => toast.show(e instanceof Error ? e.message : "Operazione non riuscita", "error");

  const add = useMutation({
    mutationFn: () => api.post("/api/cash/moves", { kind, amount: parseImporto(amount), account, purpose: kind === "spesa" ? purpose : "officina", description: desc.trim() }),
    onSuccess: () => {
      setAmount("");
      setDesc("");
      toast.show(kind === "spesa" ? "Spesa segnata" : "Incasso segnato");
      refresh();
    },
    onError: onErr,
  });
  const rebalance = useMutation({ mutationFn: () => api.post<CashOverview>("/api/cash/rebalance", {}), onSuccess: (d) => { toast.show("Ribilanciamento fatto"); refresh(d); }, onError: onErr });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/api/cash/moves/${id}`), onSuccess: () => refresh(), onError: onErr });
  const addRem = useMutation({
    mutationFn: () => api.post("/api/cash/reminders", { text: remText.trim(), due_date: remDate }),
    onSuccess: () => { setRemText(""); refresh(); },
    onError: onErr,
  });
  const doneRem = useMutation({ mutationFn: (id: string) => api.post(`/api/cash/reminders/${id}/done`, {}), onSuccess: () => refresh(), onError: onErr });
  const saveOpening = useMutation({
    mutationFn: () => api.post<CashOverview>("/api/cash/opening", { portafoglio: parseImporto(opening!.p || "0"), cassa: parseImporto(opening!.c || "0") }),
    onSuccess: (d) => { setOpening(null); refresh(d); },
    onError: onErr,
  });

  const amt = parseImporto(amount);
  const d = q.data;
  return (
    <View style={styles.screen} testID="cassa-screen">
      <Header title="Cassa e portafogli" subtitle="Piccole spese, incassi e conti della sera" onBack={() => safeBack(router)} right={<View style={{ flexDirection: "row" }}><IconButton icon="swap-vertical-bold" onPress={() => router.push("/entrate-uscite")} testID="cassa-entrate-uscite" /><IconButton icon="tune-variant" onPress={() => setOpening({ p: d ? String(d.portafoglio) : "", c: d ? String(d.cassa) : "" })} testID="cassa-opening-button" /></View>} />
      {q.isLoading ? (
        <LoadingView />
      ) : !d ? (
        <ErrorBanner message="Cassa non disponibile (serve la rete)" onRetry={() => q.refetch()} />
      ) : (
        <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }} bottomOffset={40} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.brandPrimary} />}>
          <View style={styles.wide}>
            <View style={styles.balances}>
              <Card style={styles.balance} testID="cassa-portafoglio">
                <MaterialCommunityIcons name="wallet-outline" size={24} color={colors.brandPrimary} />
                <Text style={styles.balLabel}>Portafogli</Text>
                <Text style={styles.balValue}>{eur(d.portafoglio)}</Text>
              </Card>
              <Card style={styles.balance} testID="cassa-cassa">
                <MaterialCommunityIcons name="cash-register" size={24} color={colors.brandPrimary} />
                <Text style={styles.balLabel}>Cassa officina</Text>
                <Text style={styles.balValue}>{eur(d.cassa)}</Text>
              </Card>
            </View>
            <Text style={styles.sub}>
              Oggi: spese {eur(d.today.spese)} · incassi {eur(d.today.incassi)}
            </Text>

            {opening ? (
              <Card style={{ gap: spacing.sm }} testID="cassa-opening">
                <Text style={styles.title}>Quanto hai adesso?</Text>
                <View style={styles.row}>
                  <Input label="Portafogli €" value={opening.p} onChangeText={(p) => setOpening({ ...opening, p })} keyboardType="decimal-pad" style={{ flex: 1 }} testID="cassa-opening-p" />
                  <Input label="Cassa €" value={opening.c} onChangeText={(c) => setOpening({ ...opening, c })} keyboardType="decimal-pad" style={{ flex: 1 }} testID="cassa-opening-c" />
                </View>
                <View style={styles.row}>
                  <Button label="Annulla" variant="ghost" onPress={() => setOpening(null)} style={{ flex: 1 }} testID="cassa-opening-cancel" />
                  <Button label="Imposta" onPress={() => saveOpening.mutate()} loading={saveOpening.isPending} style={{ flex: 1 }} testID="cassa-opening-save" />
                </View>
              </Card>
            ) : null}

            {d.proposal ? (
              <Card style={{ ...styles.proposal, borderColor: colors.warning }} testID="cassa-proposal">
                <View style={styles.row}>
                  <MaterialCommunityIcons name="scale-balance" size={28} color={colors.warning} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>Conti della sera</Text>
                    <Text style={styles.body} testID="cassa-proposal-text">
                      {d.proposal.text}
                    </Text>
                  </View>
                </View>
                <Button label="Fatto, conferma" icon="check" onPress={() => rebalance.mutate()} loading={rebalance.isPending} testID="cassa-rebalance" />
              </Card>
            ) : null}

            <Card style={{ gap: spacing.sm }}>
              <Seg value={kind} options={[["spesa", "Spesa"], ["incasso", "Incasso"]]} onChange={setKind} testID="cassa-kind" />
              <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Importo €" style={{ height: 56 }} testID="cassa-amount" />
              <Input value={desc} onChangeText={setDesc} placeholder={kind === "spesa" ? "Cosa (es. pompetta CMA Ricambi)" : "Da chi (es. lavoro Az. Rossi)"} testID="cassa-desc" />
              <Text style={styles.sub}>{kind === "spesa" ? "Pagata con" : "Messo in"}</Text>
              <Seg value={account} options={[["portafoglio", "Portafogli"], ["cassa", "Cassa officina"]]} onChange={setAccount} testID="cassa-account" />
              {kind === "spesa" ? (
                <>
                  <Text style={styles.sub}>Spesa per</Text>
                  <Seg value={purpose} options={[["officina", "Officina"], ["personale", "Personale"]]} onChange={setPurpose} testID="cassa-purpose" />
                </>
              ) : null}
              <Button label={kind === "spesa" ? "Segna spesa" : "Segna incasso"} icon="plus" onPress={() => add.mutate()} loading={add.isPending} disabled={isNaN(amt) || amt <= 0} testID="cassa-add" />
            </Card>

            <SectionTitle>Promemoria</SectionTitle>
            <Card style={{ gap: spacing.sm }}>
              {d.reminders.map((r) => (
                <View key={r.id} style={styles.row} testID={`cassa-reminder-${r.id}`}>
                  <MaterialCommunityIcons name="bell-ring-outline" size={22} color={r.due ? colors.error : colors.muted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.body}>{r.text}</Text>
                    {r.due_date ? <Text style={[styles.sub, r.due && { color: colors.error }]}>{fmtDate(r.due_date)}</Text> : null}
                  </View>
                  <IconButton icon="check" onPress={() => doneRem.mutate(r.id)} testID={`cassa-reminder-done-${r.id}`} tone="brand" />
                </View>
              ))}
              <Input value={remText} onChangeText={setRemText} placeholder="Es. pagare gasolio, comprare guarnizioni" testID="cassa-reminder-text" />
              <DateField label="Quando" value={remDate} onChange={setRemDate} testID="cassa-reminder-date" />
              <Button label="Aggiungi promemoria" icon="bell-plus-outline" variant="secondary" onPress={() => addRem.mutate()} disabled={!remText.trim()} loading={addRem.isPending} testID="cassa-reminder-add" />
            </Card>

            <SectionTitle>Movimenti</SectionTitle>
            {d.moves.length === 0 ? <Text style={styles.sub}>Nessun movimento.</Text> : null}
            {d.moves.map((m) => {
              const plus = m.kind === "incasso" || m.kind === "giroconto_in";
              return (
                <View key={m.id} style={styles.moveRow} testID={`cassa-move-${m.id}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.body}>{m.description || (m.kind === "spesa" ? "Spesa" : m.kind === "incasso" ? "Incasso" : "Giroconto")}</Text>
                    <Text style={styles.sub}>
                      {fmtDate(m.date)} · {m.account === "cassa" ? "Cassa" : "Portafogli"}
                      {m.kind === "spesa" ? ` · per ${m.purpose}` : ""}
                    </Text>
                  </View>
                  <Text style={[styles.moveAmt, { color: plus ? colors.success : colors.error }]}>
                    {plus ? "+" : "−"}
                    {eur(m.amount)}
                  </Text>
                  {m.kind === "spesa" || m.kind === "incasso" ? <IconButton icon="delete-outline" onPress={() => del.mutate(m.id)} testID={`cassa-move-del-${m.id}`} /> : null}
                </View>
              );
            })}
          </View>
        </KeyboardAwareScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  wide: { width: "100%", maxWidth: 760, alignSelf: "center", gap: spacing.md },
  balances: { flexDirection: "row", gap: spacing.md },
  balance: { flex: 1, gap: 4 },
  balLabel: { color: c.muted, fontSize: fontSizes.sm, fontWeight: "700" },
  balValue: { fontFamily: fonts.displayBold, fontSize: 26, color: c.onSurface },
  proposal: { gap: spacing.md, borderWidth: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  body: { color: c.onSurface, fontSize: fontSizes.base },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  seg: { flexDirection: "row", backgroundColor: c.surfaceTertiary, borderRadius: radius.pill, padding: 4, gap: 4 },
  segItem: { flex: 1, minHeight: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  segText: { fontSize: fontSizes.base, fontWeight: "700" },
  moveRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.divider },
  moveAmt: { fontFamily: fonts.displayBold, fontSize: fontSizes.base },
}));
