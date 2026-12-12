// Home: riepilogo dell'anno scelto nel menu laterale.
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { privacyOn } from "@/src/lib/lab";
import { api } from "@/src/lib/api";
import { loadFlows } from "@/src/lib/finance";
import type { Job } from "@/src/lib/types";
import { useYear, yearOf } from "@/src/lib/year";
import { makeStyles, spacing, fonts, fontSizes, useLook } from "@/src/theme";

type Rec = Record<string, unknown>;
const eur = (n: number) => (privacyOn() ? "•••• €" : `${Math.round(n).toLocaleString("it-IT")} €`);

export function HomeYear() {
  const year = useYear();
  const styles = useStyles();
  const look = useLook();
  const router = useRouter();
  const jobsQ = useQuery({ queryKey: ["jobs"], queryFn: () => api.get<Job[]>("/api/jobs") });
  const flowsQ = useQuery({ queryKey: ["flows"], queryFn: loadFlows });
  const cashQ = useQuery({ queryKey: ["cash"], queryFn: () => api.get<{ moves: Rec[] }>("/api/cash") });

  const jobs = jobsQ.data ?? [];
  const flows = flowsQ.data?.flows ?? [];
  const moves = cashQ.data?.moves ?? [];
  const jobYear = (j: Job) => yearOf(j.scheduled_date || j.created_at);

  const yj = jobs.filter((j) => jobYear(j) === year);
  const collected = jobs.reduce((a, j) => a + (j.payments ?? []).filter((p) => yearOf(p.date) === year).reduce((s, p) => s + p.amount, 0), 0);
  const yf = flows.filter((f) => yearOf(f.date) === year);
  const inv = yf.filter((f) => f.kind === "in");
  const out = yf.filter((f) => f.kind === "out");
  const ym = moves.filter((m) => yearOf(m.date) === year && (m.kind === "incasso" || m.kind === "spesa"));
  const sum = (l: { amount: number }[]) => l.reduce((a, x) => a + (Number(x.amount) || 0), 0);

  const tiles: { id: string; label: string; value: string; sub: string; to: string }[] = [
    { id: "lavori", label: "Lavori", value: String(yj.length), sub: `valore ${eur(sum(yj.map((j) => ({ amount: j.price }))))}`, to: "/lavori" },
    { id: "incassi", label: "Incassato lavori", value: eur(collected), sub: "acconti e saldi", to: "/lavori" },
    { id: "entrate", label: "Fatture Aruba", value: eur(sum(inv)), sub: `${inv.length} emesse`, to: "/entrate-uscite" },
    { id: "uscite", label: "Uscite", value: eur(sum(out)), sub: `${out.length} documenti`, to: "/entrate-uscite" },
    { id: "cassa", label: "Movimenti cassa", value: String(ym.length), sub: `+${eur(sum(ym.filter((m) => m.kind === "incasso") as never))} · −${eur(sum(ym.filter((m) => m.kind === "spesa") as never))}`, to: "/cassa" },
    { id: "piano", label: "Piano spese", value: String(year), sub: "apri l'anno", to: "/piano-spese" },
  ];

  return (
    <View style={{ gap: spacing.sm }} testID="home-year">
      <View style={styles.grid}>
        {tiles.map((t) => (
          <Pressable key={t.id} onPress={() => router.push(t.to as never)} testID={`home-year-${t.id}`} style={({ pressed }) => [styles.tile, { borderRadius: look.cardRadius }, pressed && look.pressed]}>
            <Text style={styles.label} numberOfLines={2}>{t.label} {t.id === "piano" ? "" : year}</Text>
            <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit testID={`home-year-${t.id}-value`}>{t.value}</Text>
            <Text style={styles.sub} numberOfLines={1}>{t.sub}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tile: { flexBasis: "30%", flexGrow: 1, minHeight: 80, padding: spacing.md, gap: 2, backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.border },
  label: { color: c.muted, fontSize: fontSizes.sm, fontWeight: "600" },
  value: { fontFamily: fonts.displayBold, fontSize: 22, color: c.onSurface },
  sub: { color: c.muted, fontSize: 11 },
}));
