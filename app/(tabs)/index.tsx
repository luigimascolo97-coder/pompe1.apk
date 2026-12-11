// Home semplificata: al centro il furgone e il suo magazzino, il resto in "Altre sezioni".

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { BrandSheet, ShopLogo, useLogoUrl, useSettings } from "@/src/components/brand";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { fmtDate, JOB_STATUS_LABELS } from "@/src/lib/format";
import type { DashboardStats, Part, Vehicle } from "@/src/lib/types";
import { VoiceFab } from "@/src/components/voice-fab";
import { SyncBanner } from "@/src/components/sync-banner";
import { KindBadge } from "@/src/components/customer-kind";
import { FuelSheet } from "@/src/components/fuel-sheet";
import type { CashOverview } from "@/app/cassa";
import { usesNativeTabs } from "@/src/navigation";
import { Badge, Card, Header, IconButton, LoadingView, MaterialCommunityIcons, SectionTitle } from "@/src/components/ui";
import { EveningReminder } from "@/src/components/evening-reminder";
import { HomeSummary } from "@/src/components/home-summary";
import { countIssues } from "@/src/local/quality";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

const EMPTY_STATS = { inventario_furgone: [], scorte_basse: [], scorte_basse_count: 0, prossimi_lavori: [], lavori_sospesi: [], lavori_oggi: 0 } as unknown as DashboardStats;

export default function DashboardScreen() {
  return (
    <Protected>
      <Dashboard />
    </Protected>
  );
}

function Dashboard() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [brandOpen, setBrandOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [fuelOpen, setFuelOpen] = useState(false);

  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<DashboardStats>("/api/stats/dashboard") });
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const issuesQ = useQuery({ queryKey: ["archive-check-count"], queryFn: countIssues, staleTime: 60_000 });
  const van = vehiclesQ.data?.[0];
  const vanPartsQ = useQuery({
    queryKey: ["parts", "van", van?.id],
    queryFn: () => api.get<Part[]>(`/api/parts?warehouse=${van!.id}`),
    enabled: !!van,
  });
  const settingsQ = useSettings();
  const logoUrl = useLogoUrl(settingsQ.data);

  // senza server e senza copia salvata la Home si apre comunque, vuota
  const stats = q.data ?? EMPTY_STATS;
  const sospesi = stats.lavori_sospesi ?? [];
  const cashQ = useQuery({ queryKey: ["cash"], queryFn: () => api.get<CashOverview>("/api/cash") });
  const cashBadge = (cashQ.data?.reminders.filter((r) => r.due).length ?? 0) + (cashQ.data?.proposal ? 1 : 0);
  const vanParts = vanPartsQ.data ?? [];
  const pezzi = vanParts.reduce((a, p) => a + p.quantity, 0);
  const vanLow = vanParts.filter((p) => p.min_stock > 0 && p.quantity <= p.min_stock).length;
  const openVan = () => router.push(van ? `/furgone/${van.id}` : `/magazzino?w=furgone&t=${Date.now()}`);

  const refresh = () => {
    q.refetch();
    vehiclesQ.refetch();
    vanPartsQ.refetch();
  };

  return (
    <View style={styles.screen} testID="dashboard-screen">
      <Header
        title={settingsQ.data?.name?.trim() || "Officina"}
        leading={<ShopLogo uri={logoUrl} size={48} />}
        onTitlePress={user?.role === "admin" ? () => setBrandOpen(true) : undefined}
        subtitle={user ? `${user.name && user.name !== "Titolare" ? `${user.name} · ` : ""}${user.role === "admin" ? "Titolare" : "Meccanico"}` : undefined}
        right={<IconButton icon="cog" onPress={() => router.push("/impostazioni")} testID="impostazioni-button" tone="brand" />}
      />
      {q.isLoading ? (
        <LoadingView label="Caricamento officina…" />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: 140 + bottomChrome, gap: spacing.md }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={refresh} tintColor={colors.brandPrimary} />}
        >
          {/* Il furgone */}
          <SyncBanner auto />
          <EveningReminder sospesi={sospesi.length} cashDue={cashBadge} />
          <HomeSummary oggi={stats.lavori_oggi ?? 0} sospesi={sospesi.length} scorte={stats.scorte_basse_count ?? 0} />
          <Pressable onPress={openVan} testID="home-furgone-card" style={({ pressed }) => [styles.hero, { backgroundColor: colors.brandPrimary }, pressed && { opacity: 0.85 }]}>
            <MaterialCommunityIcons name="van-utility" size={40} color={colors.onBrandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroTitle, { color: colors.onBrandPrimary }]}>{van ? van.name : "Il mio furgone"}</Text>
              <Text style={[styles.heroSub, { color: colors.onBrandPrimary }]} testID="home-furgone-info">
                {van ? `${vanParts.length} articoli · ${pezzi} pezzi${vanLow ? ` · ${vanLow} da ricaricare` : ""}` : "Aggiungi un mezzo in Flotta"}
              </Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={28} color={colors.onBrandPrimary} />
          </Pressable>

          {/* Lavoro sul campo */}
          <Pressable onPress={() => router.push("/intervento")} testID="home-arrivato" style={({ pressed }) => [styles.arrive, { backgroundColor: colors.success }, pressed && { opacity: 0.85 }]}>
            <MaterialCommunityIcons name="map-marker-check-outline" size={36} color={colors.onBrandPrimary} />
            <Text style={[styles.heroTitle, { color: colors.onBrandPrimary, flex: 1 }]}>Arrivato sul posto</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/campo")} testID="home-campo" style={styles.campoRow}>
            <MaterialCommunityIcons name="tractor-variant" size={22} color={colors.brandPrimary} />
            <Text style={[styles.link, { flex: 1 }]}>Lavori sul campo</Text>
            {sospesi.length ? <Badge label={`${sospesi.length} in sospeso`} tone="warning" testID="home-sospesi-badge" /> : null}
            <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
          </Pressable>

          {/* Tasti principali */}
          <View style={styles.bigGrid}>
            <BigAction icon="truck-check-outline" label="Carica furgone" onPress={() => (van ? router.push(`/carico/${van.id}`) : openVan())} testID="quick-carico" />
            <BigAction icon="gas-station" label="Gasolio" onPress={() => (van ? setFuelOpen(true) : openVan())} testID="quick-gasolio" />
            <BigAction icon="wallet-outline" label="Cassa e portafogli" onPress={() => router.push("/cassa")} testID="quick-cassa" badge={cashBadge} />
            <BigAction icon="clipboard-check-outline" label="Inventario furgone" onPress={() => (van ? router.push(`/inventario/${van.id}`) : openVan())} testID="quick-inventario" />
            <BigAction icon="file-document-outline" label="Carica fattura" onPress={() => router.push("/importa-fattura")} testID="quick-fattura" />
            <BigAction icon="check-decagram-outline" label="Controllo archivio" onPress={() => router.push("/controllo")} testID="quick-controllo" badge={issuesQ.data} />
            <BigAction icon="swap-vertical-bold" label="Entrate e Uscite" onPress={() => router.push("/entrate-uscite")} testID="quick-entrate-uscite" />
          </View>

          {/* Lavori in sospeso */}
          {sospesi.length ? (
            <View>
              <SectionTitle action={<Text style={[styles.link, { paddingVertical: 12, paddingHorizontal: 8 }]} onPress={() => router.push("/campo")} testID="home-sospesi-tutte">Vedi tutte</Text>}>In sospeso ({sospesi.length})</SectionTitle>
              <View style={styles.listGap}>
                {sospesi.slice(0, 3).map((j) => (
                  <Card key={j.id} onPress={() => router.push(`/intervento?job=${j.id}`)} testID={`home-sospeso-${j.id}`}>
                    <View style={styles.rowLeft}>
                      <MaterialCommunityIcons name="pause-circle" size={22} color={colors.warning} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text style={styles.itemTitle}>{j.customer_name}</Text>
                          <KindBadge kind={j.customer_kind} />
                        </View>
                        <Text style={styles.itemSub} numberOfLines={1}>
                          {[j.vehicle, j.notes].filter(Boolean).join(" · ") || "Da completare"}
                        </Text>
                      </View>
                    </View>
                  </Card>
                ))}
              </View>
            </View>
          ) : null}

          {/* Inventario furgone da fare */}
          {(stats.inventario_furgone ?? []).map((v) => (
            <Card key={v.vehicle_id} onPress={() => router.push(`/inventario/${v.vehicle_id}`)} testID={`banner-inventario-${v.vehicle_id}`}>
              <View style={styles.rowBetween}>
                <View style={styles.rowLeft}>
                  <MaterialCommunityIcons name="clipboard-check-outline" size={22} color={colors.warning} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>Fai l&apos;inventario: {v.vehicle_name}</Text>
                    <Text style={styles.itemSub}>{v.giorni === null ? "Merce mai contata" : `Ultimo conteggio ${v.giorni} giorni fa`}</Text>
                  </View>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
              </View>
            </Card>
          ))}

          {/* Scorte basse */}
          {stats.scorte_basse.length > 0 ? (
            <View>
              <SectionTitle action={<Text style={styles.link} onPress={() => router.push("/scorte")} testID="dashboard-scorte-tutte">Vedi tutte</Text>}>
                Scorte basse ({stats.scorte_basse_count})
              </SectionTitle>
              <View style={styles.listGap}>
                {stats.scorte_basse.slice(0, 3).map((p) => (
                  <Card key={p.id} onPress={() => router.push(`/ricambio/${p.id}`)} testID={`scorta-bassa-${p.id}`}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemTitle}>{p.name}</Text>
                        <Text style={styles.itemSub}>{p.code ? `Cod. ${p.code} · ` : ""}Scorta minima {p.min_stock}</Text>
                      </View>
                      <Badge label={`${p.quantity} pz`} tone={p.quantity <= 0 ? "error" : "warning"} />
                    </View>
                  </Card>
                ))}
              </View>
            </View>
          ) : null}

          {/* Prossimi lavori */}
          <View>
            <SectionTitle action={<Text style={styles.link} onPress={() => router.push("/lavori")} testID="dashboard-lavori-tutti">Tutti</Text>}>
              Prossimi lavori {stats.lavori_oggi > 0 ? `· ${stats.lavori_oggi} oggi` : ""}
            </SectionTitle>
            {stats.prossimi_lavori.length === 0 ? (
              <Card style={styles.centerCard}>
                <Text style={styles.emptyLine}>Nessun lavoro programmato</Text>
              </Card>
            ) : (
              <View style={styles.listGap}>
                {stats.prossimi_lavori.slice(0, 3).map((j) => (
                  <Card key={j.id} onPress={() => router.push(`/lavoro/${j.id}`)} testID={`prossimo-lavoro-${j.id}`}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.rowLeft}>
                          {j.priority === "urgente" ? <MaterialCommunityIcons name="alert-circle" size={16} color={colors.error} /> : null}
                          <Text style={styles.itemTitle}>{j.customer_name}</Text>
                        </View>
                        <Text style={styles.itemSub}>
                          {[j.vehicle, j.plate].filter(Boolean).join(" · ") || "—"} · {fmtDate(j.scheduled_date)}
                        </Text>
                      </View>
                      <Badge label={JOB_STATUS_LABELS[j.status] ?? String(j.status)} tone={j.status === "da_fare" ? "neutral" : j.status === "in_corso" ? "info" : "warning"} />
                    </View>
                  </Card>
                ))}
              </View>
            )}
          </View>

          {/* Il resto dell'app, a richiesta */}
          <Pressable onPress={() => setMoreOpen((o) => !o)} testID="home-altre-sezioni" style={styles.moreToggle}>
            <Text style={styles.link}>{moreOpen ? "Nascondi altre sezioni" : "Altre sezioni"}</Text>
            <MaterialCommunityIcons name={moreOpen ? "chevron-up" : "chevron-down"} size={20} color={colors.brandPrimary} />
          </Pressable>
          {moreOpen ? (
            <View style={styles.quickRow} testID="home-altre-grid">
              <QuickAction icon="wrench-outline" label="Lavoro officina" onPress={() => router.push("/lavoro/nuova")} testID="quick-nuovo-lavoro" />
              <QuickAction icon="warehouse" label="Magazzino officina" onPress={() => router.push(`/magazzino?w=officina&t=${Date.now()}`)} testID="quick-officina" />
              <QuickAction icon="chart-box-outline" label="Grafici AI" onPress={() => router.push("/grafici")} testID="quick-grafici" />
              <QuickAction icon="chart-bar" label="Piano spese" onPress={() => router.push("/piano-spese")} testID="quick-piano-spese" />
              <QuickAction icon="receipt" label="Fatture" onPress={() => router.push("/fatture")} testID="quick-fatture" />
              <QuickAction icon="package-variant" label="Ricambio" onPress={() => router.push("/ricambio/nuova")} testID="quick-nuovo-ricambio" />
              <QuickAction icon="file-table-outline" label="Tarature" onPress={() => router.push("/tarature")} testID="quick-tarature" />
              <QuickAction icon="calendar-month-outline" label="Calendario" onPress={() => router.push("/calendario")} testID="quick-calendario" />
              <QuickAction icon="swap-vertical-bold" label="Entrate e Uscite" onPress={() => router.push("/entrate-uscite")} testID="quick-eu-small" />
              <QuickAction icon="cash-multiple" label="Spese" onPress={() => router.push("/spese")} testID="quick-spese" />
              <QuickAction icon="oil" label="Olio e filtri" onPress={() => router.push("/rifiuti")} testID="quick-rifiuti" />
              <QuickAction icon="truck-outline" label="Flotta" onPress={() => router.push("/flotta")} testID="quick-flotta" />
              {user?.role === "admin" || user?.role === "amministrazione" ? (
                <QuickAction icon="chart-areaspline" label="Economia" onPress={() => router.push("/economia")} testID="quick-economia" />
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      )}
      <VoiceFab bottom={bottomChrome + 16} />
      <BrandSheet visible={brandOpen} onClose={() => setBrandOpen(false)} />
      {van ? <FuelSheet vehicleId={van.id} visible={fuelOpen} onClose={() => setFuelOpen(false)} onHistory={() => { setFuelOpen(false); router.push(`/gasolio/${van.id}`); }} /> : null}
    </View>
  );
}

function BigAction({ icon, label, onPress, testID, badge }: { icon: string; label: string; onPress: () => void; testID: string; badge?: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Card onPress={onPress} testID={testID} style={styles.bigAction}>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: colors.error }]} testID={`${testID}-badge`}>
          <Text style={[styles.badgeText, { color: colors.onBrandPrimary }]}>{badge}</Text>
        </View>
      ) : null}
      <MaterialCommunityIcons name={icon as any} size={32} color={colors.brandPrimary} />
      <Text style={styles.bigLabel}>{label}</Text>
    </Card>
  );
}

function QuickAction({ icon, label, onPress, testID }: { icon: string; label: string; onPress: () => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Card onPress={onPress} testID={testID} style={styles.quickAction}>
      <MaterialCommunityIcons name={icon as any} size={22} color={colors.brandPrimary} />
      <Text style={styles.quickLabel}>{label}</Text>
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface },
  hero: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, minHeight: 96 },
  heroTitle: { fontFamily: fonts.displayBold, fontSize: 26 },
  heroSub: { fontSize: fontSizes.base, opacity: 0.9, marginTop: 2 },
  arrive: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radius.lg, minHeight: 80 },
  campoRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48, paddingHorizontal: spacing.xs },
  badge: { position: "absolute", top: 8, right: 8, minWidth: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { fontSize: 12, fontWeight: "800" },
  bigGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  bigAction: { flexBasis: "45%", flexGrow: 1, alignItems: "center", justifyContent: "center", paddingVertical: spacing.lg, gap: spacing.sm, minHeight: 104 },
  bigLabel: { fontFamily: fonts.displaySemi, fontSize: fontSizes.lg, color: colors.onSurface, textAlign: "center" },
  quickRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  quickAction: { flexGrow: 1, minWidth: 100, alignItems: "center", paddingVertical: spacing.md, gap: 6 },
  quickLabel: { fontSize: fontSizes.sm, color: colors.onSurfaceSecondary, fontWeight: "600" },
  moreToggle: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 48 },
  listGap: { gap: spacing.sm },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md, flex: 1 },
  itemTitle: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "600" },
  itemSub: { color: colors.muted, fontSize: fontSizes.sm, marginTop: 2 },
  link: { color: colors.brandPrimary, fontSize: fontSizes.base, fontWeight: "600" },
  centerCard: { alignItems: "center" },
  emptyLine: { color: colors.muted, fontSize: fontSizes.base },
}));
