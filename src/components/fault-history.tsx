// Storico guasti: lavori passati con difetto, codici errore e soluzione (per targa o ricerca libera).

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { fmtDate } from "@/src/lib/format";
import { Card, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

export interface FaultRow {
  job_id: string;
  date: string | null;
  customer_name: string;
  vehicle: string;
  plate: string;
  pump_code: string;
  fault: string;
  error_codes: string[];
  solution: string;
  description: string;
}

export function FaultCard({ f }: { f: FaultRow }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Pressable onPress={() => router.push(`/lavoro/${f.job_id}`)} testID={`fault-${f.job_id}`}>
      <Card style={{ gap: spacing.xs }}>
        <View style={styles.head}>
          <Text style={styles.title} numberOfLines={1}>
            {[f.vehicle, f.plate].filter(Boolean).join(" · ") || f.customer_name || "Veicolo"}
          </Text>
          {f.date ? <Text style={styles.sub}>{fmtDate(f.date)}</Text> : null}
        </View>
        {f.error_codes.length ? (
          <View style={styles.codes}>
            {f.error_codes.map((c) => (
              <View key={c} style={[styles.code, { borderColor: colors.warning }]}>
                <Text style={[styles.codeText, { color: colors.warning }]}>{c}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {f.fault ? (
          <Text style={styles.body}>
            <Text style={styles.bold}>Difetto: </Text>
            {f.fault}
          </Text>
        ) : null}
        {f.solution ? (
          <Text style={styles.body}>
            <Text style={[styles.bold, { color: colors.success }]}>Soluzione: </Text>
            {f.solution}
          </Text>
        ) : (
          <Text style={styles.sub}>Soluzione non ancora registrata</Text>
        )}
        {f.pump_code ? <Text style={styles.sub}>Pompa {f.pump_code}</Text> : null}
      </Card>
    </Pressable>
  );
}

// Nel lavoro: guasti già visti sullo stesso veicolo (stessa targa)
export function FaultHistory({ plate, excludeJobId }: { plate: string; excludeJobId?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const p = plate.trim().toUpperCase();
  const q = useQuery({
    queryKey: ["faults", p, excludeJobId],
    queryFn: () => api.get<FaultRow[]>(`/api/faults?plate=${encodeURIComponent(p)}&exclude=${excludeJobId ?? ""}`),
    enabled: p.length >= 4,
  });
  if (p.length < 4) return null;
  return (
    <View style={{ gap: spacing.sm }} testID="fault-history">
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <MaterialCommunityIcons name="history" size={18} color={colors.muted} />
        <Text style={styles.label}>Storico guasti di {p}</Text>
      </View>
      {q.data && q.data.length === 0 ? (
        <Text style={styles.sub} testID="fault-history-empty">
          Nessun guasto registrato prima su questo veicolo.
        </Text>
      ) : null}
      {(q.data ?? []).slice(0, 5).map((f) => (
        <FaultCard key={f.job_id} f={f} />
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm, justifyContent: "space-between" },
  title: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700", flex: 1 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  body: { color: colors.onSurface, fontSize: fontSizes.sm, lineHeight: 20 },
  bold: { fontWeight: "700" },
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  codes: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  code: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  codeText: { fontSize: fontSizes.sm, fontWeight: "700" },
}));
