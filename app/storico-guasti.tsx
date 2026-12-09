// Storico guasti dell'officina: cerca per targa, veicolo, codice errore, pompa o sintomo.

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { safeBack } from "@/src/navigation";
import { FaultCard, type FaultRow } from "@/src/components/fault-history";
import { EmptyState, Header, Input, LoadingView, Screen } from "@/src/components/ui";
import { spacing } from "@/src/theme";

export default function StoricoGuastiRoute() {
  return (
    <Protected>
      <StoricoGuasti />
    </Protected>
  );
}

function StoricoGuasti() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const q = useQuery({
    queryKey: ["faults", "all", term],
    queryFn: () => api.get<FaultRow[]>(`/api/faults?search=${encodeURIComponent(term)}`),
    placeholderData: keepPreviousData,
  });

  return (
    <Screen testID="faults-screen">
      <Header title="Storico guasti" subtitle={`${q.data?.length ?? 0} guasti registrati · Diesel AI li usa per le diagnosi`} onBack={() => safeBack(router)} />
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}>
        <Input label="" testID="faults-search" value={search} onChangeText={setSearch} placeholder="Targa, veicolo, P0087, CP3, sintomo…" autoCapitalize="none" />
      </View>
      {q.isLoading ? (
        <LoadingView />
      ) : (
        <FlatList
          data={q.data ?? []}
          keyExtractor={(f) => f.job_id}
          renderItem={({ item }) => <FaultCard f={item} />}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: 0, gap: spacing.sm, paddingBottom: insets.bottom + 40 }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <EmptyState
              icon="car-wrench"
              title={search ? "Nessun guasto trovato" : "Ancora nessun guasto registrato"}
              message="Nel lavoro compila Difetto, Codici errore e Soluzione: li ritrovi qui e Diesel AI li suggerisce la prossima volta."
            />
          }
        />
      )}
    </Screen>
  );
}
