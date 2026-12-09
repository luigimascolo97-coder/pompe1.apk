import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import type { Settings } from "@/src/lib/types";
import { waNumber } from "@/src/lib/whatsapp";
import { safeBack } from "@/src/navigation";
import { SentOrders } from "@/src/components/sent-orders";
import { eur } from "@/src/lib/format";
import { Button, Card, EmptyState, ErrorBanner, Header, IconButton, Input, LoadingView, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

interface OrderGroup {
  supplier: string;
  key: string;
  phone: string;
  items: { part_id: string; name: string; code: string; quantity: number; min_stock: number; order_qty: number; on_order: number; best: { supplier: string; price: number } | null }[];
}

export default function OrdiniRoute() {
  return (
    <Protected>
      <Ordini />
    </Protected>
  );
}

function Ordini() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const q = useQuery({ queryKey: ["supplier-orders"], queryFn: () => api.get<OrderGroup[]>("/api/suppliers/orders") });
  const settingsQ = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });
  const groups = q.data ?? [];

  return (
    <Screen testID="ordini-screen">
      <Header title="Ordini fornitori" subtitle="Pezzi officina sotto scorta · fino al doppio del minimo" onBack={() => safeBack(router)} />
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Impossibile preparare gli ordini" onRetry={() => q.refetch()} />
      ) : (
        <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + 40 }} bottomOffset={40} keyboardShouldPersistTaps="handled">
          <SentOrders />
          {groups.length === 0 ? (
            <EmptyState icon="check-decagram-outline" title="Niente da ordinare" message="Tutti i pezzi dell'officina sono sopra la scorta minima" testID="ordini-empty" />
          ) : null}
          {groups.map((g) => (
            <SupplierCard key={g.key} group={g} shopName={settingsQ.data?.name ?? ""} />
          ))}
        </KeyboardAwareScrollView>
      )}
    </Screen>
  );
}

function SupplierCard({ group, shopName }: { group: OrderGroup; shopName: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState(group.phone);
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(group.items.map((i) => [i.part_id, i.order_qty])));
  const named = group.key !== "-";
  const tid = group.key.replace(/[^a-z0-9]+/gi, "-");

  const savePhone = useMutation({
    mutationFn: () => api.put("/api/suppliers", { name: group.supplier, phone: phone.trim() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["supplier-orders"] }),
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const lines = group.items.filter((i) => (qty[i.part_id] ?? 0) > 0);
  const message = [
    `Buongiorno${named ? ` ${group.supplier}` : ""},`,
    `vorrei ordinare:`,
    ...lines.map((i) => `• ${qty[i.part_id]} × ${i.name}${i.code ? ` (cod. ${i.code})` : ""}`),
    "",
    "Grazie, attendo conferma di disponibilità e consegna.",
    shopName,
  ]
    .filter((l, idx, arr) => !(l === "" && idx === arr.length - 1))
    .join("\n");

  // l'ordine viene registrato come "inviato": quando arriva si carica in magazzino con un tocco
  const record = useMutation({
    mutationFn: () =>
      api.post("/api/supplier-orders", { supplier: named ? group.supplier : "", phone: phone.trim(), items: lines.map((i) => ({ part_id: i.part_id, quantity: qty[i.part_id] })) }),
    onSuccess: () => {
      // azzera le quantità inviate: evita un secondo ordine identico per errore
      setQty((q) => Object.fromEntries(Object.keys(q).map((k) => [k, lines.some((l) => l.part_id === k) ? 0 : q[k]])));
      queryClient.invalidateQueries({ queryKey: ["sent-orders"] });
      queryClient.invalidateQueries({ queryKey: ["supplier-orders"] });
      toast.show("Ordine registrato: segnalo come arrivato quando ricevi i pezzi");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const send = async () => {
    if (named && phone.trim() !== group.phone) savePhone.mutate();
    const num = waNumber(phone);
    record.mutate();
    await Linking.openURL(`https://wa.me/${num}?text=${encodeURIComponent(message)}`);
  };

  return (
    <Card testID={`ordini-group-${tid}`}>
      <Text style={styles.supplier}>{group.supplier}</Text>
      {group.items.map((i) => (
        <View key={i.part_id} style={styles.line} testID={`ordini-item-${i.part_id}`}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{i.name}</Text>
            <Text style={styles.sub}>
              {i.code ? `Cod. ${i.code} · ` : ""}in officina {i.quantity} · min. {i.min_stock}
            </Text>
            {i.on_order > 0 ? (
              <Text style={[styles.sub, { color: colors.warning }]} testID={`ordini-onorder-${i.part_id}`}>
                Già ordinati {i.on_order} (in arrivo)
              </Text>
            ) : null}
            {i.best && i.best.supplier.toLowerCase() !== group.supplier.toLowerCase() ? (
              <Text style={[styles.sub, { color: colors.success }]} testID={`ordini-best-${i.part_id}`}>
                Più conveniente: {i.best.supplier} ({eur(i.best.price)})
              </Text>
            ) : null}
          </View>
          <IconButton icon="minus-circle" onPress={() => setQty((q) => ({ ...q, [i.part_id]: Math.max(0, (q[i.part_id] ?? 0) - 1) }))} testID={`ordini-minus-${i.part_id}`} />
          <Text style={[styles.qty, !(qty[i.part_id] > 0) && { color: colors.muted }]} testID={`ordini-qty-${i.part_id}`}>
            {qty[i.part_id] ?? 0}
          </Text>
          <IconButton icon="plus-circle" tone="brand" onPress={() => setQty((q) => ({ ...q, [i.part_id]: (q[i.part_id] ?? 0) + 1 }))} testID={`ordini-plus-${i.part_id}`} />
        </View>
      ))}
      <Input
        label={named ? "WhatsApp fornitore (viene ricordato)" : "WhatsApp (vuoto = scegli il contatto)"}
        value={phone}
        onChangeText={setPhone}
        onBlur={() => named && phone.trim() !== group.phone && savePhone.mutate()}
        keyboardType="phone-pad"
        placeholder="Es. 333 1234567"
        testID={`ordini-phone-${tid}`}
      />
      <Button label={`Invia ordine su WhatsApp (${lines.length})`} icon="whatsapp" onPress={send} disabled={!lines.length || record.isPending} full testID={`ordini-send-${tid}`} />
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  supplier: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingVertical: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.divider },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  qty: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: 22, minWidth: 32, textAlign: "center" },
}));
