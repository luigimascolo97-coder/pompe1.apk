// "Copia inventario da altro furgone": allestisce un furgone nuovo con gli stessi articoli (e soglie), con anteprima e conferma.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/src/lib/api";
import type { Vehicle } from "@/src/lib/types";
import { copyInventoryLocal } from "@/src/local/warehouse";
import { Button, Card, Chip } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

export function CopyInventory({ vehicleId }: { vehicleId: string }) {
  const styles = useStyles();
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const [withQty, setWithQty] = useState(false);
  const [preview, setPreview] = useState<{ created: number; updated: number; pcs: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const vansQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles"), enabled: open });
  const vans = (vansQ.data ?? []).filter((v) => v.id !== vehicleId && v.vehicle_type !== "personale");

  const calc = async (f: string | null, q: boolean) => {
    setPreview(f ? await copyInventoryLocal(f, vehicleId, q, false, null) : null);
  };
  const apply = async () => {
    if (!from) return;
    setBusy(true);
    try {
      const r = await copyInventoryLocal(from, vehicleId, withQty, true, null);
      await qc.invalidateQueries();
      toast.show(`Inventario copiato: ${r.created} articoli nuovi, ${r.updated} già presenti`);
      setOpen(false);
      setPreview(null);
      setFrom(null);
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Copia non riuscita", "error");
    } finally {
      setBusy(false);
    }
  };

  if (!open) return <Button label="Copia inventario da altro furgone" icon="content-copy" variant="secondary" size="sm" onPress={() => setOpen(true)} testID="copy-inventory-open" />;
  return (
    <Card style={{ gap: spacing.sm }} testID="copy-inventory">
      <Text style={styles.title}>Copia inventario da altro furgone</Text>
      {vans.length === 0 && !vansQ.isLoading ? <Text style={styles.sub}>Nessun altro furgone aziendale in flotta.</Text> : null}
      <View style={styles.wrap}>
        {vans.map((v) => (
          <Chip key={v.id} label={v.name} selected={from === v.id} onPress={() => { setFrom(v.id); void calc(v.id, withQty); }} testID={`copy-from-${v.id}`} />
        ))}
      </View>
      <View style={styles.wrap}>
        <Chip label="Solo articoli e soglie" selected={!withQty} onPress={() => { setWithQty(false); void calc(from, false); }} testID="copy-mode-anagrafica" />
        <Chip label="Anche le quantità" selected={withQty} onPress={() => { setWithQty(true); void calc(from, true); }} testID="copy-mode-qty" />
      </View>
      {preview ? (
        <Text style={styles.sub} testID="copy-preview">
          Anteprima: {preview.created} articoli nuovi su questo furgone, {preview.updated} già presenti (non duplicati){withQty ? ` · ${preview.pcs} pz copiati (l'Officina non viene scalata)` : " · quantità a 0"}
        </Text>
      ) : null}
      <View style={styles.wrap}>
        <Button label="Annulla" variant="ghost" size="sm" onPress={() => { setOpen(false); setPreview(null); }} testID="copy-cancel" />
        <Button label="Conferma e copia" icon="check" size="sm" disabled={!from || !preview} loading={busy} onPress={apply} testID="copy-apply" />
      </View>
    </Card>
  );
}

const useStyles = makeStyles((c) => ({
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
}));
