// Lavori sul campo (furgone): arrivo sul posto, lavori in sospeso, prossimi lavori e cosa rimettere nel furgone.
// Separato dai lavori in officina e dalla parte fatture/ordini.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { fmtDate } from "@/src/lib/format";
import type { DashboardStats, Vehicle } from "@/src/lib/types";
import { restockToLoadList } from "@/src/components/restock-card";
import { getDraft, getRestock, removeRestock, type FieldDraft, type RestockItem } from "@/src/local/field";
import { safeBack } from "@/src/navigation";
import { Badge, Button, Card, Header, MaterialCommunityIcons, Screen, SectionTitle } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { KindBadge } from "@/src/components/customer-kind";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export default function CampoRoute() {
  return (
    <Protected>
      <Campo />
    </Protected>
  );
}

function Campo() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<FieldDraft | null>(null);
  const [restock, setRestock] = useState<RestockItem[]>([]);
  const [busy, setBusy] = useState(false);

  const statsQ = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<DashboardStats>("/api/stats/dashboard") });
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const van = vehiclesQ.data?.[0];

  const reload = useCallback(() => {
    getDraft().then(setDraft);
    getRestock().then(setRestock);
  }, []);
  useFocusEffect(reload);

  const sospesi = statsQ.data?.lavori_sospesi ?? [];
  const prossimi = statsQ.data?.prossimi_lavori ?? [];

  const done = async (id: string) => {
    await removeRestock(id);
    reload();
  };
  // i pezzi da rimettere vanno nella lista di carico del furgone (stesso codice in officina)
  const toLoadList = async () => {
    if (!van) return;
    setBusy(true);
    try {
      const { added, missing } = await restockToLoadList(van.id, restock);
      qc.invalidateQueries({ queryKey: ["loadlist"] });
      toast.show(added ? `${added} ${added === 1 ? "pezzo messo" : "pezzi messi"} nella lista di carico` : "Nessun pezzo trovato in officina", added ? undefined : "error");
      if (missing.length) toast.show(`Da ordinare (non in officina): ${missing.join(", ")}`, "error");
      reload();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Serve la rete per la lista di carico", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="campo-screen">
      <Header title="Lavori sul campo" subtitle="Interventi esterni con il furgone" onBack={() => safeBack(router)} />
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={statsQ.isRefetching} onRefresh={() => { statsQ.refetch(); reload(); }} tintColor={colors.brandPrimary} />}
      >
        <View style={styles.wide}>
          <Pressable onPress={() => router.push("/intervento")} style={({ pressed }) => [styles.arrive, { backgroundColor: colors.brandPrimary }, pressed && { opacity: 0.85 }]} testID="campo-arrivato">
            <MaterialCommunityIcons name={draft ? "progress-wrench" : "map-marker-check-outline"} size={44} color={colors.onBrandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.arriveTitle, { color: colors.onBrandPrimary }]}>{draft ? "Continua intervento" : "Arrivato sul posto"}</Text>
              <Text style={[styles.arriveSub, { color: colors.onBrandPrimary }]}>
                {draft ? `${draft.customer_name || "Cliente da scrivere"} · ${draft.parts.length} pezzi` : "Apri l'intervento: pezzi dal furgone, importo, chiusura"}
              </Text>
            </View>
          </Pressable>

          <Card onPress={() => router.push("/mezzi-agricoli")} testID="campo-mezzi">
            <View style={styles.row}>
              <MaterialCommunityIcons name="tractor" size={28} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Trattori e mezzi</Text>
                <Text style={styles.sub}>Archivio dei mezzi: modello, targa/matricola, pompa</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
            </View>
          </Card>

          <SectionTitle>In sospeso ({sospesi.length})</SectionTitle>
          {sospesi.length === 0 ? (
            <Text style={styles.sub}>Nessun lavoro in sospeso.</Text>
          ) : (
            sospesi.map((j) => (
              <Card key={j.id} onPress={() => router.push(`/intervento?job=${j.id}`)} testID={`campo-sospeso-${j.id}`}>
                <View style={styles.row}>
                  <MaterialCommunityIcons name="pause-circle" size={28} color={colors.warning} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={styles.title}>{j.customer_name}</Text>
                      <KindBadge kind={j.customer_kind} />
                    </View>
                    <Text style={styles.sub} numberOfLines={2}>
                      {[j.vehicle, j.notes].filter(Boolean).join(" · ") || "Da completare"}
                    </Text>
                  </View>
                  <Badge label="Riprendi" tone="warning" />
                </View>
              </Card>
            ))
          )}

          <SectionTitle>Prossimi lavori</SectionTitle>
          {prossimi.length === 0 ? (
            <Text style={styles.sub}>Nessun lavoro programmato.</Text>
          ) : (
            prossimi.slice(0, 5).map((j) => (
              <Card key={j.id} onPress={() => router.push(`/lavoro/${j.id}`)} testID={`campo-prossimo-${j.id}`}>
                <Text style={styles.title}>{j.customer_name}</Text>
                <Text style={styles.sub}>
                  {[j.vehicle, j.plate].filter(Boolean).join(" · ") || "—"} · {fmtDate(j.scheduled_date)}
                </Text>
              </Card>
            ))
          )}

          <SectionTitle>Da rimettere nel furgone ({restock.length})</SectionTitle>
          {restock.length === 0 ? (
            <Text style={styles.sub}>Furgone a posto: niente da ricaricare.</Text>
          ) : (
            <Card style={{ gap: spacing.sm }} testID="campo-restock">
              {restock.map((r) => (
                <View key={r.part_id} style={styles.row} testID={`campo-restock-${r.part_id}`}>
                  <Text style={styles.qty}>{r.quantity}×</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{r.name}</Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {r.code ? `${r.code} · ` : ""}
                      {r.jobs.join(", ")}
                    </Text>
                  </View>
                  <Button label="Caricato" size="sm" variant="secondary" onPress={() => void done(r.part_id)} testID={`campo-restock-done-${r.part_id}`} />
                </View>
              ))}
              <Button label="Metti nella lista di carico" icon="truck-check-outline" onPress={toLoadList} loading={busy} disabled={!van} testID="campo-restock-loadlist" />
            </Card>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  wide: { width: "100%", maxWidth: 760, alignSelf: "center", gap: spacing.md },
  arrive: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, minHeight: 104 },
  arriveTitle: { fontFamily: fonts.displayBold, fontSize: 26 },
  arriveSub: { fontSize: fontSizes.base, opacity: 0.9, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  qty: { fontFamily: fonts.displayBold, fontSize: 22, color: c.brandPrimary, minWidth: 40 },
}));
