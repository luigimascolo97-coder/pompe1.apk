import { useQuery } from "@tanstack/react-query";
import { openDrawer } from "@/src/components/app-drawer";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Linking, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, initials } from "@/src/lib/format";
import type { Customer } from "@/src/lib/types";
import { VoiceFab } from "@/src/components/voice-fab";
import { SupplierList } from "@/src/components/supplier-list";
import { usesNativeTabs } from "@/src/navigation";
import { Badge, Chip, EmptyState, ErrorBanner, FAB, Header, IconButton, Input, LoadingView } from "@/src/components/ui";
import { KindBadge } from "@/src/components/customer-kind";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

export default function ClientiScreen() {
  return (
    <Protected>
      <Clienti />
    </Protected>
  );
}

function Clienti() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"clienti" | "fornitori">("clienti");
  const [kind, setKind] = useState<"tutti" | "piva" | "privato">("tutti");

  const q = useQuery({ queryKey: ["customers"], queryFn: () => api.get<Customer[]>("/api/customers") });

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    const byKind = (q.data ?? []).filter((c) => kind === "tutti" || (c.kind === "piva" ? "piva" : "privato") === kind);
    if (!s) return byKind;
    return byKind.filter((c) => [c.name, c.company, c.phone, c.piva, c.cf].some((f) => (f ?? "").toLowerCase().includes(s)));
  }, [q.data, search, kind]);

  return (
    <Protected>
      <View style={styles.screen} testID="clienti-screen">
        <Header onMenu={openDrawer} title={tab === "clienti" ? "Clienti" : "Fornitori"} subtitle={tab === "clienti" ? `${q.data?.length ?? 0} clienti registrati` : "Chi ti vende ricambi e servizi"} />
        <View style={styles.tabs}>
          <Chip label="Clienti" selected={tab === "clienti"} onPress={() => { setTab("clienti"); setSearch(""); }} testID="rubrica-tab-clienti" />
          <Chip label="Fornitori" selected={tab === "fornitori"} onPress={() => { setTab("fornitori"); setSearch(""); }} testID="rubrica-tab-fornitori" />
        </View>
        <View style={styles.searchWrap}>
          <Input
            testID="clienti-search-input"
            placeholder={tab === "clienti" ? "Cerca nome, azienda, telefono…" : "Cerca fornitore, referente, telefono…"}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>

        {tab === "clienti" ? (
          <View style={styles.tabs} testID="clienti-kind-filter">
            {(["tutti", "piva", "privato"] as const).map((k) => (
              <Chip key={k} label={k === "tutti" ? "Tutti" : k === "piva" ? "P.IVA" : "Privati"} selected={kind === k} onPress={() => setKind(k)} testID={`clienti-kind-${k}`} />
            ))}
          </View>
        ) : null}
        {tab === "fornitori" ? (
          <SupplierList search={search} bottomPad={130 + bottomChrome} />
        ) : q.isLoading ? (
          <LoadingView />
        ) : q.isError ? (
          <ErrorBanner message="Impossibile caricare i clienti" onRetry={() => q.refetch()} />
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: 130 + bottomChrome }}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
            renderItem={({ item }) => (
              <CustomerRow
                customer={item}
                onPress={() => router.push(`/cliente/${item.id}`)}
                onCall={() => Linking.openURL(`tel:${item.phone.replace(/\s/g, "")}`)}
                onWhatsApp={() => Linking.openURL(`https://wa.me/${item.phone.replace(/[^0-9]/g, "")}`)}
              />
            )}
            ListEmptyComponent={
              <EmptyState
                icon="account-multiple-outline"
                title="Nessun cliente registrato"
                message={search ? "Nessun risultato per la ricerca" : "Aggiungi il primo cliente alla rubrica"}
                actionLabel={search ? undefined : "Aggiungi cliente"}
                onAction={search ? undefined : () => router.push("/cliente/nuova")}
                testID="clienti-empty"
              />
            }
          />
        )}

        {tab === "clienti" ? (
          <FAB label="Aggiungi cliente" icon="plus" onPress={() => router.push("/cliente/nuova")} bottom={bottomChrome + 16} testID="nuovo-cliente-fab" />
        ) : (
          <FAB label="Gestisci fornitori" icon="truck-delivery-outline" onPress={() => router.push("/fornitori")} bottom={bottomChrome + 16} testID="gestisci-fornitori-fab" />
        )}

        <VoiceFab bottom={bottomChrome + 16} />
      </View>
    </Protected>
  );
}

function CustomerRow({ customer, onPress, onCall, onWhatsApp }: { customer: Customer; onPress: () => void; onCall: () => void; onWhatsApp: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]} testID={`customer-row-${customer.id}`}>
      <View style={[styles.avatar, { backgroundColor: colors.surfaceTertiary }]}>
        <Text style={[styles.avatarText, { color: colors.brandPrimary }]}>{initials(customer.company || customer.name)}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {customer.name}
          </Text>
          <KindBadge kind={customer.kind} testID={`customer-kind-${customer.id}`} />
          {(customer.spent ?? 0) > 0 ? <Badge label={eur(customer.spent ?? 0)} tone="brand" testID={`customer-spent-${customer.id}`} /> : null}
        </View>
        <Text style={styles.sub} numberOfLines={1}>
          {customer.company || customer.phone || "—"}
        </Text>
      </View>
      {customer.phone ? (
        <View style={styles.actions}>
          <IconButton icon="phone" onPress={onCall} testID={`customer-call-${customer.id}`} tone="brand" />
          <IconButton icon="whatsapp" onPress={onWhatsApp} testID={`customer-whatsapp-${customer.id}`} />
        </View>
      ) : (
        <IconButton icon="chevron-right" onPress={onPress} testID={`customer-open-${customer.id}`} />
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  searchWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  tabs: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: spacing.md,
  },
  avatar: { width: 44, height: 44, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700", flexShrink: 1 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.xs },
}));
