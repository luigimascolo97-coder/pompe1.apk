// "Da rimettere nel furgone": un unico punto per i pezzi usati negli interventi e le scorte sotto il minimo.
// Tutto confluisce nella lista di carico del furgone (spunti quando lo carichi e passa dall'officina al furgone).

import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/src/lib/api";
import type { Part } from "@/src/lib/types";
import { getRestock, removeRestock, type RestockItem } from "@/src/local/field";
import { RefillSheet, useRefill } from "@/src/components/refill-sheet";
import { Button, Card } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

const nc = (c: string) => (c || "").replace(/[\s.\-/]/g, "").toUpperCase();
const nn = (s: string) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// pezzi usati negli interventi -> lista di carico (stesso prodotto in officina)
export async function restockToLoadList(vanId: string, items: RestockItem[]): Promise<{ added: number; missing: string[] }> {
  const officina = await api.get<Part[]>("/api/parts?warehouse=officina");
  let added = 0;
  const missing: string[] = [];
  for (const r of items) {
    const src = officina.find((p) => (nc(r.code) && nc(p.code) === nc(r.code)) || nn(p.name) === nn(r.name));
    if (!src) {
      missing.push(r.name);
      continue;
    }
    await api.post(`/api/vans/${vanId}/loadlist`, { part_id: src.id, quantity: r.quantity });
    await removeRestock(r.part_id);
    added++;
  }
  return { added, missing };
}

export function useRestockCount(vanId: string | null) {
  const [items, setItems] = useState<RestockItem[]>([]);
  const refillQ = useRefill(vanId);
  useFocusEffect(useCallback(() => void getRestock().then(setItems), []));
  return items.length + (refillQ.data ?? []).filter((r) => r.proposed > 0).length;
}

export function RestockCard({ vanId }: { vanId: string }) {
  const styles = useStyles();
  const toast = useToast();
  const qc = useQueryClient();
  const [items, setItems] = useState<RestockItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [refillOpen, setRefillOpen] = useState(false);
  const refillQ = useRefill(vanId);
  const low = (refillQ.data ?? []).filter((r) => r.proposed > 0).length;
  const reload = useCallback(() => void getRestock().then(setItems), []);
  useFocusEffect(reload);

  const toList = async () => {
    setBusy(true);
    try {
      const { added, missing } = await restockToLoadList(vanId, items);
      qc.invalidateQueries({ queryKey: ["loadlist"] });
      const msg = [added ? `${added} ${added === 1 ? "pezzo messo" : "pezzi messi"} nella lista` : "", missing.length ? `Da ordinare (non in officina): ${missing.join(", ")}` : ""].filter(Boolean).join(". ");
      toast.show(msg || "Nessun pezzo trovato in officina", missing.length || !added ? "error" : undefined);
      reload();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Serve la rete per la lista di carico", "error");
    } finally {
      setBusy(false);
    }
  };

  if (!items.length && !low) return null;
  return (
    <Card style={{ gap: spacing.sm }} testID="restock-card">
      {items.length ? (
        <View style={{ gap: spacing.xs }}>
          <Text style={styles.title}>Usati negli interventi ({items.length})</Text>
          <Text style={styles.sub} numberOfLines={2}>
            {items.map((r) => `${r.quantity}× ${r.name}`).join(", ")}
          </Text>
          <Button label="Metti tutto nella lista" icon="playlist-plus" size="sm" onPress={() => void toList()} loading={busy} testID="restock-to-list" />
        </View>
      ) : null}
      {low ? (
        <View style={{ gap: spacing.xs }}>
          <Text style={styles.title}>Sotto la scorta minima ({low})</Text>
          <Button label="Vedi proposta di ricarica" icon="refresh" size="sm" variant="secondary" onPress={() => setRefillOpen(true)} testID="restock-refill" />
        </View>
      ) : null}
      <RefillSheet vehicleId={vanId} visible={refillOpen} onClose={() => setRefillOpen(false)} />
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
}));
