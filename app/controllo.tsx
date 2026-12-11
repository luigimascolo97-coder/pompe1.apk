// Controllo archivio: trova problemi nei dati del telefono e propone correzioni applicate solo dopo conferma.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected } from "@/src/lib/auth";
import { checkArchive, type Issue } from "@/src/local/quality";
import { Badge, Button, Card, Chip, ChipRow, ConfirmDialog, EmptyState, Header, LoadingView, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes } from "@/src/theme";

const GROUPS = ["Tutti", "Magazzino", "Lavori", "Clienti", "Gasolio"] as const;

export default function ControlloScreen() {
  return (
    <Protected>
      <Controllo />
    </Protected>
  );
}

function Controllo() {
  const styles = useStyles();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [group, setGroup] = useState<(typeof GROUPS)[number]>("Tutti");
  const [pending, setPending] = useState<Issue | null>(null);
  const [running, setRunning] = useState(false);
  const q = useQuery({ queryKey: ["archive-check"], queryFn: () => checkArchive() });
  const list = useMemo(() => (q.data ?? []).filter((i) => group === "Tutti" || i.group === group), [q.data, group]);
  const alte = (q.data ?? []).filter((i) => i.severity === "alta").length;

  const apply = async () => {
    if (!pending?.fix) return;
    setRunning(true);
    try {
      await pending.fix.run();
      toast.show("Correzione applicata");
      setPending(null);
      await qc.invalidateQueries();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Correzione non riuscita", "error");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Screen testID="controllo-screen">
      <Header title="Controllo archivio" subtitle={q.data ? `${q.data.length} segnalazioni · ${alte} importanti` : undefined} onBack={() => safeBack(router)} />
      <ChipRow>
        {GROUPS.map((g) => (
          <Chip key={g} label={g === "Tutti" ? `Tutti (${q.data?.length ?? 0})` : `${g} (${(q.data ?? []).filter((i) => i.group === g).length})`} selected={group === g} onPress={() => setGroup(g)} testID={`controllo-group-${g}`} />
        ))}
      </ChipRow>
      {q.isLoading ? (
        <LoadingView label="Controllo i dati del telefono…" />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 32 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
          ListEmptyComponent={<EmptyState icon="check-decagram-outline" title="Archivio in ordine" message="Nessuna scheda incompleta, prezzo anomalo o doppione trovato." />}
          renderItem={({ item }) => (
            <Card testID={`issue-${item.id}`}>
              <View style={styles.top}>
                <Badge label={item.severity === "alta" ? "Importante" : item.severity === "media" ? "Da vedere" : "Consiglio"} tone={item.severity === "alta" ? "error" : item.severity === "media" ? "warning" : "neutral"} />
                <Text style={styles.group}>{item.group}</Text>
              </View>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.detail}>{item.detail}</Text>
              <View style={styles.actions}>
                {item.open ? <Button label="Apri" size="sm" variant="ghost" icon="open-in-new" onPress={() => router.push(item.open as never)} testID={`issue-open-${item.id}`} /> : null}
                {item.fix ? <Button label={item.fix.label} size="sm" icon="auto-fix" onPress={() => setPending(item)} testID={`issue-fix-${item.id}`} /> : null}
              </View>
            </Card>
          )}
        />
      )}
      <ConfirmDialog
        visible={!!pending}
        title="Confermi la correzione?"
        message={pending?.fix?.preview ?? ""}
        confirmLabel="Conferma e applica"
        destructive={false}
        loading={running}
        onConfirm={apply}
        onCancel={() => setPending(null)}
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.xs },
  group: { color: c.muted, fontSize: fontSizes.sm, fontWeight: "600" },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  detail: { color: c.muted, fontSize: fontSizes.sm, marginTop: 2 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm, marginTop: spacing.sm },
}));
