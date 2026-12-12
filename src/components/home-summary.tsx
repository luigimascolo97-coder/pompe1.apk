// Sintesi operativa della Home: indicatori chiave toccabili (tutti dai dati del telefono).
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { privacyOn } from "@/src/lib/lab";
import { api } from "@/src/lib/api";
import { MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, useLook, useTheme } from "@/src/theme";

type Rec = Record<string, unknown>;
const eur = (n: number) => (privacyOn() ? "•••• €" : `${Math.round(n).toLocaleString("it-IT")} €`);

export function HomeSummary({ oggi, sospesi, scorte, year }: { oggi: number; sospesi: number; scorte: number; year: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const look = useLook();
  const router = useRouter();
  const now = new Date();
  const month = `${year}-${String(now.getMonth() + 1).padStart(2, "0")}`; // mese locale (non UTC)
  const costsQ = useQuery({ queryKey: ["vehicle-costs-summary", year], queryFn: () => api.get<{ total: number; vehicles: Rec[] }>(`/api/vehicles/costs?year=${year}`) });
  const vehicles = costsQ.data?.vehicles ?? [];
  const items = vehicles.flatMap((v) => ((v.items as Rec[]) ?? []));
  const fuelMonth = items.filter((i) => i.kind === "carburante" && String(i.date).startsWith(month)).reduce((a, i) => a + Number(i.amount || 0), 0);
  const fleetMonth = items.filter((i) => String(i.date).startsWith(month)).reduce((a, i) => a + Number(i.amount || 0), 0);

  const tiles: { icon: string; label: string; value: string; tone: string; to: string; id: string }[] = [
    { icon: "calendar-today", label: "Lavori oggi", value: String(oggi), tone: colors.info, to: "/calendario", id: "oggi" },
    { icon: "pause-circle-outline", label: "In sospeso", value: String(sospesi), tone: sospesi ? colors.warning : colors.muted, to: "/campo", id: "sospesi" },
    { icon: "package-variant-closed-remove", label: "Scorte basse", value: String(scorte), tone: scorte ? colors.error : colors.muted, to: "/scorte", id: "scorte" },
    { icon: "gas-station", label: "Gasolio mese", value: eur(fuelMonth), tone: colors.brandPrimary, to: "/costi-mezzi", id: "gasolio" },
    { icon: "truck-outline", label: "Flotta mese", value: eur(fleetMonth), tone: colors.brandPrimary, to: "/costi-mezzi", id: "flotta" },
    { icon: "chart-box-outline", label: `Flotta ${year}`, value: eur(costsQ.data?.total ?? 0), tone: colors.onSurface, to: "/costi-mezzi", id: "anno" },
  ];
  return (
    <View testID="home-summary">
      <Text style={styles.heading}>Sintesi operativa</Text>
      <View style={styles.grid}>
        {tiles.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => router.push(t.to as never)}
            testID={`kpi-${t.id}`}
            style={({ pressed }) => [styles.tile, { borderRadius: look.cardRadius }, look.shadow, pressed && look.pressed]}
          >
            <MaterialCommunityIcons name={t.icon as never} size={20} color={t.tone} />
            <Text style={[styles.value, { color: t.tone }]} numberOfLines={1} adjustsFontSizeToFit>
              {t.value}
            </Text>
            <Text style={styles.label} numberOfLines={1}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  heading: { fontFamily: fonts.displaySemi, fontSize: fontSizes.xl, color: c.onSurface, marginBottom: spacing.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tile: { flexBasis: "30%", flexGrow: 1, minHeight: 88, padding: spacing.md, gap: 2, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  value: { fontFamily: fonts.displayBold, fontSize: 26 },
  label: { color: c.muted, fontSize: fontSizes.sm, fontWeight: "600" },
}));
