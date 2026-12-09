// Rubrica fornitori nella scheda Clienti: separati dai clienti, con chiamata e WhatsApp.

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FlatList, Linking, Pressable, RefreshControl, Text, View } from "react-native";

import { api } from "@/src/lib/api";
import { initials } from "@/src/lib/format";
import type { Supplier } from "@/src/lib/types";
import { Badge, EmptyState, ErrorBanner, IconButton, LoadingView } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

export function SupplierList({ search, bottomPad }: { search: string; bottomPad: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const q = useQuery({ queryKey: ["suppliers"], queryFn: () => api.get<Supplier[]>("/api/suppliers") });
  const s = search.trim().toLowerCase();
  const data = (q.data ?? []).filter((x) => !s || [x.name, x.contact, x.phone, x.email].some((f) => (f ?? "").toLowerCase().includes(s)));

  if (q.isLoading) return <LoadingView />;
  if (q.isError) return <ErrorBanner message="Impossibile caricare i fornitori" onRetry={() => q.refetch()} />;
  return (
    <FlatList
      data={data}
      keyExtractor={(x) => x.key}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: bottomPad }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
      renderItem={({ item }) => (
        <Pressable onPress={() => router.push("/fornitori")} style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]} testID={`supplier-row-${item.key}`}>
          <View style={[styles.avatar, { backgroundColor: colors.surfaceTertiary }]}>
            <Text style={[styles.avatarText, { color: colors.info }]}>{initials(item.name)}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {item.name}
              </Text>
              <Badge label={item.primary ? "★ Principale" : "Fornitore"} tone={item.primary ? "brand" : "info"} />
            </View>
            <Text style={styles.sub} numberOfLines={1}>
              {[item.notes, item.contact, item.phone || item.email, item.parts_count ? `${item.parts_count} ricambi` : ""].filter(Boolean).join(" · ") || "—"}
            </Text>
          </View>
          {item.phone ? (
            <View style={styles.actions}>
              <IconButton icon="phone" onPress={() => Linking.openURL(`tel:${item.phone.replace(/\s/g, "")}`)} testID={`supplier-call-${item.key}`} tone="brand" />
              <IconButton icon="whatsapp" onPress={() => Linking.openURL(`https://wa.me/${item.phone.replace(/[^0-9]/g, "")}`)} testID={`supplier-whatsapp-${item.key}`} />
            </View>
          ) : null}
        </Pressable>
      )}
      ListEmptyComponent={
        <EmptyState
          icon="truck-delivery-outline"
          title="Nessun fornitore"
          message={s ? "Nessun risultato per la ricerca" : "Aggiungi i fornitori di ricambi da Magazzino → Fornitori"}
          actionLabel={s ? undefined : "Gestisci fornitori"}
          onAction={s ? undefined : () => router.push("/fornitori")}
          testID="fornitori-empty"
        />
      }
    />
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: spacing.md },
  avatar: { width: 44, height: 44, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  nameRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700", flexShrink: 1 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.xs },
}));
