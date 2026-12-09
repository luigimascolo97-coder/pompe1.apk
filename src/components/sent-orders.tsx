// Ordini inviati ai fornitori: segna l'arrivo e carica i pezzi in magazzino (con prezzo e listino aggiornato).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Modal, Platform, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { api } from "@/src/lib/api";
import { eur, parseImporto } from "@/src/lib/format";
import { Badge, Button, Card, ConfirmDialog, IconButton } from "@/src/components/ui";
import { PriceSuggestionDialog, type PriceSuggestion } from "@/src/components/price-suggestion";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export interface SupplierOrder {
  id: string;
  supplier: string;
  status: "inviato" | "parziale" | "ricevuto" | "in_carico";
  sent_at: string;
  sent_by: string;
  received_at: string | null;
  items: { part_id: string; name: string; code: string; quantity: number; unit_price: number; received_qty: number }[];
}

const asDate = (s: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);

export function SentOrders() {
  const styles = useStyles();
  const toast = useToast();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["sent-orders"], queryFn: () => api.get<SupplierOrder[]>("/api/supplier-orders") });
  const [receiving, setReceiving] = useState<SupplierOrder | null>(null);
  const [toCancel, setToCancel] = useState<SupplierOrder | null>(null);
  const [showDone, setShowDone] = useState(false);

  const cancel = useMutation({
    mutationFn: (o: SupplierOrder) => api.delete(`/api/supplier-orders/${o.id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sent-orders"] });
      queryClient.invalidateQueries({ queryKey: ["supplier-orders"] });
      setToCancel(null);
      toast.show("Ordine annullato");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const all = q.data ?? [];
  const open = all.filter((o) => o.status === "inviato");
  const done = all.filter((o) => o.status !== "inviato").slice(0, 10);
  if (!all.length) return null;

  return (
    <View style={{ gap: spacing.sm }} testID="sent-orders-section">
      <Text style={styles.label}>Ordini inviati · in attesa ({open.length})</Text>
      {open.map((o) => (
        <Card key={o.id} testID={`sent-order-${o.id}`}>
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <Text style={styles.supplier}>{o.supplier}</Text>
              <Text style={styles.sub}>
                Inviato il {asDate(o.sent_at).toLocaleDateString("it-IT")}
                {o.sent_by ? ` da ${o.sent_by}` : ""}
              </Text>
            </View>
            <IconButton icon="close-circle-outline" tone="danger" onPress={() => setToCancel(o)} testID={`sent-order-cancel-${o.id}`} />
          </View>
          {o.items.map((i) => (
            <Text key={i.part_id} style={styles.item}>
              • {i.quantity} × {i.name}
            </Text>
          ))}
          <Button label="Arrivato: carica in magazzino" icon="package-down" onPress={() => setReceiving(o)} full testID={`sent-order-receive-${o.id}`} />
        </Card>
      ))}
      {done.length ? (
        <Button label={showDone ? "Nascondi ordini arrivati" : `Ordini arrivati (${done.length})`} variant="ghost" size="sm" onPress={() => setShowDone((v) => !v)} testID="sent-orders-toggle-done" />
      ) : null}
      {showDone
        ? done.map((o) => (
            <Card key={o.id} testID={`done-order-${o.id}`}>
              <View style={styles.head}>
                <Text style={[styles.supplier, { flex: 1 }]}>{o.supplier}</Text>
                <Badge label={o.status === "parziale" ? "Arrivato in parte" : "Arrivato"} tone={o.status === "parziale" ? "warning" : "success"} />
              </View>
              <Text style={styles.sub}>Arrivato il {o.received_at ? asDate(o.received_at).toLocaleDateString("it-IT") : "-"}</Text>
              {o.items.map((i) => (
                <Text key={i.part_id} style={styles.item}>
                  • {i.received_qty}/{i.quantity} × {i.name} · {eur(i.unit_price)}
                </Text>
              ))}
            </Card>
          ))
        : null}
      <ReceiveSheet order={receiving} onClose={() => setReceiving(null)} />
      <ConfirmDialog
        visible={!!toCancel}
        title="Eliminare l'ordine?"
        message="L'ordine viene tolto dalla lista e i pezzi tornano da ordinare."
        confirmLabel="Elimina ordine"
        onConfirm={() => toCancel && cancel.mutate(toCancel)}
        onCancel={() => setToCancel(null)}
        loading={cancel.isPending}
      />
    </View>
  );
}

function ReceiveSheet({ order, onClose }: { order: SupplierOrder | null; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [qty, setQty] = useState<Record<string, string>>({});
  const [price, setPrice] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<PriceSuggestion[]>([]);
  const [lastId, setLastId] = useState<string | null>(null);

  // precompila quando si apre un nuovo ordine
  if (order && order.id !== lastId) {
    setLastId(order.id);
    setQty(Object.fromEntries(order.items.map((i) => [i.part_id, String(i.quantity)])));
    setPrice(Object.fromEntries(order.items.map((i) => [i.part_id, String(i.unit_price ?? 0).replace(".", ",")])));
    setError(null);
  }

  const receive = useMutation({
    mutationFn: () =>
      api.post<SupplierOrder & { price_suggestions: PriceSuggestion[] }>(`/api/supplier-orders/${order!.id}/receive`, {
        items: order!.items.map((i) => ({ part_id: i.part_id, quantity: parseImporto(qty[i.part_id] ?? "0"), unit_price: parseImporto(price[i.part_id] ?? "0") })),
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries();
      toast.show(r.status === "parziale" ? "Ordine caricato in parte" : "Ordine arrivato: pezzi caricati");
      onClose();
      setLastId(null);
      if (r.price_suggestions?.length) setSuggestions(r.price_suggestions);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });

  const submit = () => {
    if (!order) return;
    for (const i of order.items) {
      const n = parseImporto(qty[i.part_id] ?? "");
      const p = parseImporto(price[i.part_id] ?? "");
      if (isNaN(n) || n < 0) return setError(`${i.name}: quantità non valida`);
      if (isNaN(p) || p < 0) return setError(`${i.name}: prezzo non valido`);
    }
    if (order.items.every((i) => parseImporto(qty[i.part_id] ?? "0") === 0)) return setError("Inserisci almeno un pezzo arrivato");
    setError(null);
    receive.mutate();
  };

  return (
    <>
      <Modal visible={!!order} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="receive-sheet">
            <KeyboardAwareScrollView contentContainerStyle={{ gap: spacing.md }} bottomOffset={24} keyboardShouldPersistTaps="handled">
              <Text style={styles.title}>Ordine arrivato</Text>
              <Text style={styles.sub}>{order?.supplier} · controlla quantità e prezzo pagato per ogni pezzo</Text>
              {order?.items.map((i) => (
                <View key={i.part_id} style={styles.recRow} testID={`receive-row-${i.part_id}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{i.name}</Text>
                    <Text style={styles.sub}>Ordinati {i.quantity}</Text>
                  </View>
                  <View style={styles.field}>
                    <Text style={styles.fieldLabel}>Arrivati</Text>
                    <TextInput
                      style={styles.input}
                      value={qty[i.part_id] ?? ""}
                      onChangeText={(v) => {
                        setQty((s) => ({ ...s, [i.part_id]: v }));
                        setError(null);
                      }}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      testID={`receive-qty-${i.part_id}`}
                    />
                  </View>
                  <View style={styles.field}>
                    <Text style={styles.fieldLabel}>€ cad.</Text>
                    <TextInput
                      style={[styles.input, { width: 84 }]}
                      value={price[i.part_id] ?? ""}
                      onChangeText={(v) => {
                        setPrice((s) => ({ ...s, [i.part_id]: v }));
                        setError(null);
                      }}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      testID={`receive-price-${i.part_id}`}
                    />
                  </View>
                </View>
              ))}
              {error ? (
                <Text style={styles.error} testID="receive-error">
                  {error}
                </Text>
              ) : null}
              <View style={styles.actions}>
                <Button label="Annulla" variant="secondary" size="sm" onPress={onClose} testID="receive-cancel-button" style={{ flex: 1 }} />
                <Button label="Carica" icon="package-down" size="sm" onPress={submit} loading={receive.isPending} testID="receive-save-button" style={{ flex: 1 }} />
              </View>
            </KeyboardAwareScrollView>
          </View>
        </View>
      </Modal>
      <PriceSuggestionDialog items={suggestions} onClose={() => setSuggestions([])} />
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  supplier: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, textTransform: "uppercase" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  item: { color: colors.onSurfaceSecondary, fontSize: fontSizes.sm },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  panel: { maxHeight: Platform.OS === "web" ? "90%" : "92%", borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1, padding: spacing.lg, paddingBottom: spacing.xl },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  recRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.divider },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  field: { alignItems: "center", gap: 2 },
  fieldLabel: { color: colors.muted, fontSize: 11 },
  input: { width: 60, height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceTertiary, color: colors.onSurface, textAlign: "center", fontFamily: fonts.displayBold, fontSize: 18 },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
}));
