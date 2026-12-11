// Servizi per l'officina: ritiro olio esausto e rifiuti speciali (Ecologia De Vita) con deposito, scadenza e formulari, tutto dal telefono.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Linking, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { fmtDate, todayStr } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import { Badge, Button, Card, Header, LoadingView, MaterialCommunityIcons, SectionTitle } from "@/src/components/ui";
import { useYear } from "@/src/lib/year";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

interface Entry { id: string; kind: "carico" | "scarico"; waste: "olio" | "filtri"; quantity: number; date: string; fir: string; company: string }
interface Status { entries: Entry[]; stock: { olio: number; filtri: number }; last_pickup: string | null; next_pickup: string | null; company: string; company_phone: string }

export default function ServiziRoute() {
  return (
    <Protected>
      <Servizi />
    </Protected>
  );
}

function Servizi() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const year = useYear();
  const q = useQuery({ queryKey: ["waste"], queryFn: () => api.get<Status>("/api/waste") });
  const d = q.data;
  const days = d?.next_pickup ? Math.round((Date.parse(`${d.next_pickup}T00:00:00`) - Date.parse(`${todayStr()}T00:00:00`)) / 86400000) : null;
  const pickups = (d?.entries ?? []).filter((e) => e.kind === "scarico" && e.date.startsWith(String(year)));
  return (
    <View style={styles.screen} testID="servizi-screen">
      <Header title="Servizi" subtitle="Olio esausto e rifiuti speciali" onBack={() => safeBack(router)} />
      {q.isLoading || !d ? (
        <LoadingView />
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }}>
          <Card style={{ gap: spacing.sm }} testID="servizi-ditta">
            <View style={styles.row}>
              <MaterialCommunityIcons name="recycle" size={30} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{d.company || "Ecologia De Vita"}</Text>
                <Text style={styles.sub}>Ritiro olio esausto e filtri usati{d.company_phone ? ` · ${d.company_phone}` : ""}</Text>
              </View>
            </View>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sub}>Olio in deposito</Text>
                <Text style={styles.value} testID="servizi-olio">{d.stock.olio} L</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sub}>Filtri in deposito</Text>
                <Text style={styles.value} testID="servizi-filtri">{d.stock.filtri} kg</Text>
              </View>
            </View>
            {d.company_phone ? <Button label="Chiama la ditta" icon="phone" size="sm" variant="secondary" onPress={() => void Linking.openURL(`tel:${d.company_phone.replace(/[^\d+]/g, "")}`)} testID="servizi-chiama" /> : null}
          </Card>

          <SectionTitle>Scadenze</SectionTitle>
          <Card testID="servizi-scadenza">
            <View style={styles.row}>
              <MaterialCommunityIcons name="calendar-clock" size={24} color={days !== null && days <= 14 ? colors.warning : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{d.next_pickup ? `Prossimo ritiro verso il ${fmtDate(d.next_pickup)}` : "Nessun ritiro registrato"}</Text>
                <Text style={styles.sub}>{d.last_pickup ? `Ultimo ritiro ${fmtDate(d.last_pickup)} · circa ogni 4 mesi` : "Registra il primo ritiro per avere la scadenza"}</Text>
              </View>
              {days !== null ? <Badge label={days < 0 ? "Scaduto" : days === 0 ? "Oggi" : `tra ${days} gg`} tone={days <= 0 ? "error" : days <= 14 ? "warning" : "neutral"} /> : null}
            </View>
          </Card>

          <SectionTitle>Registri</SectionTitle>
          <Button label="Registro carico / scarico" icon="notebook-outline" onPress={() => router.push("/rifiuti")} testID="servizi-registro" />

          <SectionTitle>Documenti · formulari {year}</SectionTitle>
          {pickups.length === 0 ? <Text style={styles.sub} testID="servizi-no-docs">Nessun ritiro registrato nel {year}.</Text> : null}
          {pickups.map((e) => (
            <Card key={e.id} onPress={() => router.push("/rifiuti")} testID={`servizi-doc-${e.id}`}>
              <View style={styles.row}>
                <MaterialCommunityIcons name="file-document-outline" size={22} color={colors.brandPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{e.fir ? `FIR ${e.fir}` : "Formulario senza numero"}</Text>
                  <Text style={styles.sub}>{fmtDate(e.date)} · {e.waste === "olio" ? `Olio ${e.quantity} L` : `Filtri ${e.quantity} kg`} · {e.company}</Text>
                </View>
              </View>
            </Card>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  value: { fontFamily: fonts.displayBold, fontSize: 24, color: c.onSurface },
}));
