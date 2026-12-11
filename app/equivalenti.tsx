// Collega equivalenti: gruppi di articoli intercambiabili (marche e codici diversi). Salvati sul telefono e nel backup JSON.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { eur } from "@/src/lib/format";
import { safeBack } from "@/src/navigation";
import { db, type LPart } from "@/src/local/store";
import { deleteGroup, listGroups, memberKey, saveGroup, suggestGroups, type EquivGroup, type EquivSuggestion } from "@/src/local/equiv";
import { Button, Card, EmptyState, FAB, Header, IconButton, Input, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

export default function EquivalentiRoute() {
  return (
    <Protected>
      <Equivalenti />
    </Protected>
  );
}

const norm = (s: string) => s.toLowerCase().replace(/[\s.\-/]/g, "");

function Equivalenti() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { part } = useLocalSearchParams<{ part?: string }>();
  const groupsQ = useQuery({ queryKey: ["equiv-groups"], queryFn: listGroups });
  const partsQ = useQuery({ queryKey: ["equiv-parts"], queryFn: async () => (await db()).parts.filter((p) => !p.deleted_at) });
  const [editing, setEditing] = useState<{ id?: string; name: string; members: string[] } | null>(null);

  // un solo articolo per codice: la scheda Officina ha la precedenza sulle copie dei furgoni
  const catalog = useMemo(() => {
    const m = new Map<string, LPart>();
    for (const p of partsQ.data ?? []) {
      const k = memberKey(p);
      if (!m.has(k) || (!p.vehicle_id && m.get(k)!.vehicle_id)) m.set(k, p);
    }
    return m;
  }, [partsQ.data]);

  useEffect(() => {
    if (!part || !partsQ.data || !groupsQ.data || editing) return;
    const p = partsQ.data.find((x) => x.id === part);
    if (!p) return;
    const k = memberKey(p);
    const g = groupsQ.data.find((x) => x.members.includes(k));
    setEditing(g ? { id: g.id, name: g.name, members: g.members } : { name: p.name, members: [k] });
  }, [part, partsQ.data, groupsQ.data, editing]);

  if (editing) return <Editor draft={editing} catalog={catalog} onClose={() => (part ? safeBack(router) : setEditing(null))} />;
  const groups = groupsQ.data ?? [];
  return (
    <Screen testID="equivalenti-screen">
      <Header title="Prodotti equivalenti" subtitle={`${groups.length} gruppi collegati`} onBack={() => safeBack(router)} />
      <FlatList
        data={groups}
        keyExtractor={(g) => g.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 120 }}
        ListHeaderComponent={<Suggestions catalog={catalog} groups={groups} />}
        ListEmptyComponent={<EmptyState icon="link-variant" title="Nessun gruppo" message="Collega lo stesso pezzo di marche diverse (es. filtro CAV Bosch, UFI, Delphi): aprendone uno vedrai subito gli altri." />}
        renderItem={({ item }) => <GroupCard group={item} catalog={catalog} onPress={() => setEditing({ id: item.id, name: item.name, members: item.members })} />}
      />
      <FAB label="Collega equivalenti" icon="link-plus" onPress={() => setEditing({ name: "", members: [] })} bottom={insets.bottom} testID="equiv-new" />
    </Screen>
  );
}

// Diesel AI propone gruppi di equivalenti: "Collega" con un tocco (si unisce a un gruppo esistente se c'è già)
function Suggestions({ catalog, groups }: { catalog: Map<string, LPart>; groups: EquivGroup[] }) {
  const styles = useStyles();
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<EquivSuggestion[] | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const r = await suggestGroups();
      setList(r);
      if (!r.length) toast.show("Nessun nuovo equivalente trovato");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Diesel AI non disponibile", "error");
    } finally {
      setBusy(false);
    }
  };
  const link = async (sg: EquivSuggestion, i: number) => {
    const ex = groups.find((g) => g.members.some((m) => sg.members.includes(m)));
    await saveGroup({ id: ex?.id, name: ex?.name || sg.name, members: [...new Set([...(ex?.members ?? []), ...sg.members])] });
    await qc.invalidateQueries({ queryKey: ["equiv-groups"] });
    await qc.invalidateQueries({ queryKey: ["equiv-linked"] });
    setList((l) => (l ?? []).filter((_, j) => j !== i));
    toast.show("Equivalenti collegati");
  };
  return (
    <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
      <Button label="Suggerisci equivalenti con Diesel AI" icon="robot-happy" variant="secondary" onPress={run} loading={busy} testID="equiv-suggest" />
      {(list ?? []).map((sg, i) => (
        <Card key={sg.members.join()} testID={`equiv-sugg-${i}`} style={{ gap: spacing.xs }}>
          <Text style={styles.title}>{sg.name || "Possibili equivalenti"}</Text>
          {sg.members.map((m) => {
            const p = catalog.get(m);
            return p ? <Text key={m} style={styles.sub} numberOfLines={1}>• {[p.name, p.supplier, p.code && `Cod. ${p.code}`].filter(Boolean).join(" · ")}</Text> : null;
          })}
          {sg.reason ? <Text style={styles.sub}>{sg.reason}</Text> : null}
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <Button label="Ignora" variant="ghost" size="sm" onPress={() => setList((l) => (l ?? []).filter((_, j) => j !== i))} testID={`equiv-sugg-skip-${i}`} />
            <Button label="Collega" icon="link-variant" size="sm" onPress={() => void link(sg, i)} testID={`equiv-sugg-link-${i}`} />
          </View>
        </Card>
      ))}
    </View>
  );
}

function GroupCard({ group, catalog, onPress }: { group: EquivGroup; catalog: Map<string, LPart>; onPress: () => void }) {
  const styles = useStyles();
  const items = group.members.map((m) => catalog.get(m)).filter((p): p is LPart => !!p);
  return (
    <Card onPress={onPress} testID={`equiv-group-${group.id}`}>
      <Text style={styles.title}>{group.name || items[0]?.name || "Gruppo"}</Text>
      <Text style={styles.sub} numberOfLines={3}>{items.map((p) => [p.supplier, p.code].filter(Boolean).join(" ") || p.name).join(" · ")}</Text>
    </Card>
  );
}

function Editor({ draft, catalog, onClose }: { draft: { id?: string; name: string; members: string[] }; catalog: Map<string, LPart>; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(draft.name);
  const [sel, setSel] = useState<string[]>(draft.members);
  const [search, setSearch] = useState("");
  const list = useMemo(() => {
    const s = norm(search);
    const all = [...catalog.entries()];
    const f = s ? all.filter(([, p]) => norm(`${p.name} ${p.code} ${p.supplier} ${(p.alt_codes ?? []).map((a) => a.code).join(" ")}`).includes(s)) : all;
    return f.sort(([a], [b]) => Number(sel.includes(b)) - Number(sel.includes(a))).slice(0, 200);
  }, [catalog, search, sel]);
  const toggle = (k: string) => setSel((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]));
  const save = async () => {
    try {
      await saveGroup({ id: draft.id, name, members: sel });
      await qc.invalidateQueries({ queryKey: ["equiv-groups"] });
      await qc.invalidateQueries({ queryKey: ["equiv-linked"] });
      toast.show(`${sel.length} articoli collegati`);
      onClose();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Errore", "error");
    }
  };
  return (
    <Screen testID="equiv-editor">
      <Header title={draft.id ? "Modifica gruppo" : "Collega equivalenti"} subtitle={`${sel.length} selezionati`} onBack={onClose} right={draft.id ? <IconButton icon="link-off" tone="danger" onPress={async () => { await deleteGroup(draft.id!); await qc.invalidateQueries({ queryKey: ["equiv-groups"] }); await qc.invalidateQueries({ queryKey: ["equiv-linked"] }); onClose(); }} testID="equiv-delete" /> : undefined} />
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}>
        <Input label="Nome del gruppo" value={name} onChangeText={setName} placeholder="Es. Filtro CAV gasolio" testID="equiv-name" />
        <Input placeholder="Cerca articolo, codice, marca…" value={search} onChangeText={setSearch} testID="equiv-search" />
      </View>
      <FlatList
        data={list}
        keyExtractor={([k]) => k}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.xs, paddingBottom: insets.bottom + 100 }}
        renderItem={({ item: [k, p] }) => {
          const on = sel.includes(k);
          return (
            <Pressable onPress={() => toggle(k)} style={[styles.row, on && { borderColor: colors.brandPrimary }]} testID={`equiv-pick-${p.id}`} accessibilityState={{ checked: on }}>
              <MaterialCommunityIcons name={on ? "checkbox-marked" : "checkbox-blank-outline"} size={24} color={on ? colors.brandPrimary : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.sub} numberOfLines={1}>{[p.supplier, p.code && `Cod. ${p.code}`, `${p.quantity} pz`, p.sale_price ? eur(p.sale_price) : ""].filter(Boolean).join(" · ")}</Text>
              </View>
            </Pressable>
          );
        }}
      />
      <View style={[styles.bar, { paddingBottom: insets.bottom + spacing.sm }]}>
        <Button label={`Salva collegamento (${sel.length})`} icon="link-variant" onPress={save} disabled={sel.length < 2} full testID="equiv-save" />
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  title: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  bar: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, backgroundColor: c.surface },
}));
