// Stato Archivio Locale: quanti dati ci sono (clienti, trattori, prodotti, foto, lavori in sospeso).

import { useQuery } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";

import { api } from "@/src/lib/api";
import type { Customer, DashboardStats, Part } from "@/src/lib/types";
import { myTractors } from "@/src/local/tractors";
import { usePartPhotos, getJobPhotosCount } from "@/src/local/photos";
import { stats } from "@/src/local/store";
import { MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

export function ArchiveStatus() {
  const styles = useStyles();
  const { colors } = useTheme();
  const customersQ = useQuery({ queryKey: ["customers"], queryFn: () => api.get<Customer[]>("/api/customers") });
  const partsQ = useQuery({ queryKey: ["parts", "tutti"], queryFn: () => api.get<Part[]>("/api/parts?warehouse=tutti") });
  const statsQ = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<DashboardStats>("/api/stats/dashboard") });
  const partPhotos = Object.keys(usePartPhotos()).length;
  const [local, setLocal] = useState<{ tractors: number; jobPhotos: number; imported: string | null }>({ tractors: 0, jobPhotos: 0, imported: null });
  useFocusEffect(
    useCallback(() => {
      void (async () => setLocal({ tractors: (await myTractors()).length, jobPhotos: await getJobPhotosCount(), imported: (await stats()).imported_at }))();
    }, []),
  );

  const n = (v: number | undefined) => (v === undefined ? "…" : String(v));
  const items: { icon: Icon; label: string; value: string }[] = [
    { icon: "account-group-outline", label: "Clienti", value: n(customersQ.data?.length) },
    { icon: "tractor-variant", label: "Trattori / mezzi", value: String(local.tractors) },
    { icon: "package-variant-closed", label: "Prodotti", value: n(partsQ.data?.length) },
    { icon: "image-multiple-outline", label: "Foto salvate", value: String(partPhotos + local.jobPhotos) },
    { icon: "pause-circle-outline", label: "Lavori in sospeso", value: n(statsQ.data?.lavori_sospesi?.length) },
  ];
  return (
    <View style={{ gap: spacing.sm }} testID="archive-status">
      <View style={styles.grid}>
        {items.map((it) => (
          <View key={it.label} style={styles.cell} testID={`archive-${it.label}`}>
            <MaterialCommunityIcons name={it.icon} size={22} color={colors.brandPrimary} />
            <Text style={styles.value}>{it.value}</Text>
            <Text style={styles.label}>{it.label}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.sub}>
        Magazzino sul telefono: {local.imported ? `copiato il ${new Date(local.imported).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}` : "non ancora copiato"} · foto prodotti {partPhotos}, foto interventi {local.jobPhotos}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  cell: { flexGrow: 1, flexBasis: 140, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, gap: 2 },
  value: { fontFamily: fonts.displayBold, fontSize: 26, color: c.onSurface },
  label: { color: c.muted, fontSize: fontSizes.sm },
  sub: { color: c.muted, fontSize: fontSizes.sm },
}));
