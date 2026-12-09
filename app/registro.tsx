// Registro attività (sola lettura): chi ha cambiato cosa, quando, valore prima e dopo.

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { safeBack } from "@/src/navigation";
import { Card, Chip, EmptyState, Header, Input, LoadingView, Screen } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

interface Entry { id: string; at: string; user_name: string; op: string; entity?: string; label?: string; before?: Record<string, unknown>; after?: Record<string, unknown>; actions?: string[] }

const ENTITIES = [
  { key: "", label: "Tutto" },
  { key: "parts", label: "Ricambi" },
  { key: "jobs", label: "Lavori" },
  { key: "invoices", label: "Fatture" },
];
const fmt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

export default function RegistroRoute() {
  return (
    <Protected>
      <Registro />
    </Protected>
  );
}

function Registro() {
  const styles = useStyles();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [entity, setEntity] = useState("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const q = useQuery({
    queryKey: ["activity", entity, term],
    queryFn: () => api.get<Entry[]>(`/api/activity-log?entity=${entity}&search=${encodeURIComponent(term)}`),
    placeholderData: keepPreviousData,
  });

  return (
    <Screen testID="registro-screen">
      <Header title="Registro attività" subtitle="Non modificabile · prezzi, giacenze, lavori, fatture, cancellazioni" onBack={() => safeBack(router)} />
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}>
        <Input label="" testID="registro-search" value={search} onChangeText={setSearch} placeholder="Cerca utente, operazione, articolo…" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
          {ENTITIES.map((e) => <Chip key={e.key || "all"} label={e.label} selected={entity === e.key} onPress={() => setEntity(e.key)} testID={`registro-filter-${e.key || "all"}`} />)}
        </View>
      </View>
      {q.isLoading ? <LoadingView /> : (
        <FlatList
          data={q.data ?? []}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 40 }}
          ListEmptyComponent={<EmptyState icon="clipboard-text-clock-outline" title="Nessuna attività" message="Le modifiche a prezzi, giacenze, lavori e fatture compariranno qui." />}
          renderItem={({ item }) => (
            <Card style={{ gap: 4 }} testID={`registro-${item.id}`}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
                <Text style={styles.op}>{item.op}</Text>
                <Text style={styles.sub}>{new Date(item.at + (item.at.endsWith("Z") ? "" : "Z")).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}</Text>
              </View>
              <Text style={styles.sub}>{item.user_name}{item.label ? ` · ${item.label}` : ""}</Text>
              {Object.keys(item.after ?? item.before ?? {}).map((k) => (
                <Text key={k} style={styles.body}>{k}: {fmt(item.before?.[k])} → {fmt(item.after?.[k])}</Text>
              ))}
              {item.op === "eliminazione" ? Object.entries(item.before ?? {}).map(([k, v]) => <Text key={k} style={styles.body}>{k}: {fmt(v)}</Text>) : null}
              {item.actions?.map((a, i) => <Text key={i} style={styles.body}>• {a}</Text>)}
            </Card>
          )}
        />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  op: { color: colors.brandPrimary, fontSize: fontSizes.base, fontWeight: "700", flex: 1 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  body: { color: colors.onSurface, fontSize: fontSizes.sm },
}));
