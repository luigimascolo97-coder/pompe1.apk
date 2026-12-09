import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { storage } from "@/src/utils/storage";
import { BrandSheet, ShopLogo, useLogoUrl, useSettings } from "@/src/components/brand";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, eurCompact, fmtDate, giorniLabel, JOB_STATUS_LABELS, RENEWAL_LABELS } from "@/src/lib/format";
import type { DashboardStats } from "@/src/lib/types";
import { UpcomingExpenses } from "@/src/components/upcoming-expenses";
import { VoiceFab } from "@/src/components/voice-fab";
import { usesNativeTabs } from "@/src/navigation";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  Header,
  IconButton,
  LoadingView,
  MaterialCommunityIcons,
  SectionTitle,
  StatCard,
} from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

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

  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<DashboardStats>("/api/stats/dashboard") });

  const stats = q.data;
  const settingsQ = useSettings();
  const logoUrl = useLogoUrl(settingsQ.data);
  const [brandOpen, setBrandOpen] = useState(false);
  const empty = !!stats && stats.lavori_attivi === 0 && stats.scadenze.length === 0 && stats.scorte_basse_count === 0 && stats.prossimi_lavori.length === 0;

  const deadlineIcon: Record<string, string> = { assicurazione: "shield-car", bollo: "receipt", revisione: "car-wrench", manutenzione: "car-wrench" };

  // importi nascosti (es. davanti ai clienti): scelta ricordata sul dispositivo
  const [hideMoney, setHideMoney] = useState<boolean | null>(null);
  useEffect(() => {
    storage.getItem("home_hide_money", false).then((v) => setHideMoney(!!v));
  }, []);
  const toggleMoney = () => {
    setHideMoney((h) => {
      storage.setItem("home_hide_money", !h);
      return !h;
    });
  };
  // finché la preferenza non è letta gli importi restano nascosti (niente lampo di cifre)
  const money = (txt: string) => (hideMoney !== false ? "€ •••" : txt);
  const maxSerie = Math.max(1, ...(stats?.serie_mensile ?? []).map((s) => s.incassato));
  const currentMonthKey = (stats?.serie_mensile ?? []).length
    ? stats!.serie_mensile[stats!.serie_mensile.length - 1].chiave
    : "";

  return (
    <Protected>
      <View style={styles.screen} testID="dashboard-screen">
        <Header
          title={settingsQ.data?.name?.trim() || "Officina"}
          leading={<ShopLogo uri={logoUrl} size={48} />}
          onTitlePress={user?.role === "admin" ? () => setBrandOpen(true) : undefined}
          subtitle={user ? `${user.name && user.name !== "Titolare" ? `${user.name} · ` : ""}${user.role === "admin" ? "Titolare" : "Meccanico"}` : undefined}
          right={
            <View style={{ flexDirection: "row", gap: spacing.xs }}>
              <IconButton
                icon={hideMoney ? "eye-off-outline" : "eye-outline"}
                onPress={toggleMoney}
                testID="toggle-money-button"
              />
              {user?.role === "admin" ? <IconButton icon="pencil" onPress={() => setBrandOpen(true)} testID="brand-edit-button" /> : null}
              <IconButton icon="cog" onPress={() => router.push("/impostazioni")} testID="impostazioni-button" tone="brand" />
            </View>
          }
        />
        {q.isLoading ? (
          <LoadingView label="Caricamento officina…" />
        ) : q.isError || !stats ? (
          <ErrorBanner message="Errore di connessione al database officina" onRetry={() => q.refetch()} />
        ) : (
          <ScrollView
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: 140 + bottomChrome, gap: spacing.md }}
            refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          >
            {empty ? (
              <EmptyState
                icon="progress-wrench"
                title="Nessuna attività registrata oggi"
                message="Crea il primo ordine di lavoro per iniziare"
                actionLabel="Crea nuovo lavoro"
                onAction={() => router.push("/lavoro/nuova")}
                testID="dashboard-empty"
              />
            ) : null}

            {/* KPI */}
            <View style={styles.kpiGrid}>
              <StatCard
                label={`Incassato ${stats.mese_label}`}
                value={money(eur(stats.incassato_mese))}
                icon="currency-eur"
                tone="brand"
                onPress={() => router.push("/fatture")}
                testID="kpi-incassato"
              />
              <StatCard
                label="Da incassare"
                value={money(eur(stats.da_incassare))}
                icon="cash"
                tone={stats.scadute_count > 0 ? "error" : "warning"}
                onPress={() => router.push("/fatture")}
                testID="kpi-da-incassare"
              />
              <StatCard
                label="Lavori attivi"
                value={String(stats.lavori_attivi)}
                icon="progress-wrench"
                tone="info"
                onPress={() => router.push("/lavori")}
                testID="kpi-lavori-attivi"
              />
              <StatCard
                label="Scorte basse"
                value={String(stats.scorte_basse_count)}
                icon="package-variant-closed"
                tone={stats.scorte_basse_count > 0 ? "warning" : "success"}
                onPress={() => router.push("/magazzino")}
                testID="kpi-scorte-basse"
              />
            </View>

            {/* Azioni rapide */}
            <View style={styles.quickRow}>
              <QuickAction icon="wrench-outline" label="Nuovo lavoro" onPress={() => router.push("/lavoro/nuova")} testID="quick-nuovo-lavoro" />
              <QuickAction icon="receipt" label="Fatture" onPress={() => router.push("/fatture")} testID="quick-fatture" />
              <QuickAction icon="calendar-month-outline" label="Calendario" onPress={() => router.push("/calendario")} testID="quick-calendario" />
              <QuickAction icon="file-document-outline" label="Nuova fattura" onPress={() => router.push("/fattura/nuova")} testID="quick-nuova-fattura" />
              <QuickAction icon="package-variant" label="Ricambio" onPress={() => router.push("/ricambio/nuova")} testID="quick-nuovo-ricambio" />
              <QuickAction icon="van-utility" label="Furgone" onPress={() => router.push(`/magazzino?w=furgone&t=${Date.now()}`)} testID="quick-furgone" />
              <QuickAction icon="cash-multiple" label="Spese" onPress={() => router.push("/spese")} testID="quick-spese" />
              <QuickAction icon="oil" label="Olio e filtri" onPress={() => router.push("/rifiuti")} testID="quick-rifiuti" />
              <QuickAction icon="file-table-outline" label="Tarature" onPress={() => router.push("/tarature")} testID="quick-tarature" />
              <QuickAction icon="truck-outline" label="Flotta" onPress={() => router.push("/flotta")} testID="quick-flotta" />
            </View>

            {/* Scadenze flotta */}
            {stats.scadenze.length > 0 ? (
              <View>
                <SectionTitle action={<Text style={styles.link} onPress={() => router.push("/flotta")} testID="dashboard-scadenze-tutte">Vedi flotta</Text>}>
                  Scadenze flotta
                </SectionTitle>
                <View style={styles.listGap}>
                  {stats.scadenze.slice(0, 4).map((s, i) => (
                    <Card key={`${s.vehicle_id}-${s.tipo}-${i}`} onPress={() => router.push(`/veicolo/${s.vehicle_id}`)} testID={`scadenza-${i}`}>
                      <View style={styles.rowBetween}>
                        <View style={styles.rowLeft}>
                          <MaterialCommunityIcons name={(deadlineIcon[s.tipo] ?? "car") as any} size={22} color={colors.brandPrimary} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.itemTitle}>{s.vehicle_name}{s.targa ? ` · ${s.targa}` : ""}</Text>
                            <Text style={styles.itemSub}>
                              {RENEWAL_LABELS[s.tipo] ?? s.tipo} · {fmtDate(s.data)}
                            </Text>
                          </View>
                        </View>
                        <Badge label={giorniLabel(s.giorni)} tone={s.giorni < 0 ? "error" : s.giorni <= 15 ? "warning" : "info"} testID={`scadenza-badge-${i}`} />
                      </View>
                    </Card>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Scorte basse */}
            {stats.scorte_basse.length > 0 ? (
              <View>
                <SectionTitle action={<Text style={styles.link} onPress={() => router.push("/magazzino")} testID="dashboard-scorte-tutte">Magazzino</Text>}>
                  Scorte basse ({stats.scorte_basse_count})
                </SectionTitle>
                <View style={styles.listGap}>
                  {stats.scorte_basse.map((p) => (
                    <Card key={p.id} onPress={() => router.push(`/ricambio/${p.id}`)} testID={`scorta-bassa-${p.id}`}>
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>{p.name}</Text>
                          <Text style={styles.itemSub}>{p.code ? `Cod. ${p.code} · ` : ""}Scorta minima {p.min_stock}</Text>
                        </View>
                        <Badge label={`${p.quantity} pz`} tone={p.quantity <= 0 ? "error" : "warning"} testID={`scorta-qty-${p.id}`} />
                      </View>
                    </Card>
                  ))}
                </View>
              </View>
            ) : null}

            {stats.spese_in_scadenza?.length ? (
              <>
                <SectionTitle>Spese da affrontare</SectionTitle>
                <UpcomingExpenses items={stats.spese_in_scadenza} money={money} />
              </>
            ) : null}
            {(stats.accantonamento_mese || stats.tasse_mese?.count || stats.ritiro_rifiuti || stats.tagliandi?.length) ? <SectionTitle>Promemoria</SectionTitle> : null}
            {stats.accantonamento_mese ? (
              <Card onPress={() => router.push("/accantonamento")} testID="banner-accantonamento">
                <View style={styles.rowBetween}>
                  <View style={styles.rowLeft}>
                    <MaterialCommunityIcons name="piggy-bank-outline" size={22} color={colors.brandPrimary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>Accantona questo mese: {money(eur(stats.accantonamento_mese))}</Text>
                      <Text style={styles.itemSub}>Per essere pronto ai prossimi F24 · vedi il piano</Text>
                    </View>
                  </View>
                  <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
                </View>
              </Card>
            ) : null}
            {/* F24: tasse e contributi del mese da accantonare */}
            {stats.tasse_mese?.count ? (
              <Card onPress={() => router.push("/spese")} style={{ gap: spacing.xs }} testID="banner-tasse">
                <View style={styles.rowBetween}>
                  <View style={styles.rowLeft}>
                    <MaterialCommunityIcons name="bank-outline" size={22} color={stats.tasse_mese.overdue_total ? colors.error : colors.warning} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>Tasse di {stats.tasse_mese.mese_label} (F24)</Text>
                      <Text style={styles.itemSub}>
                        Da accantonare: {money(eur(stats.tasse_mese.total))}
                        {stats.tasse_mese.overdue_total ? ` · di cui scadute ${money(eur(stats.tasse_mese.overdue_total))}` : ""}
                      </Text>
                    </View>
                  </View>
                  <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
                </View>
                <Text style={styles.itemSub}>{stats.tasse_mese.count} da pagare: il dettaglio è in Prossime spese</Text>
              </Card>
            ) : null}

            {stats.ritiro_rifiuti ? (
              <Card onPress={() => router.push("/rifiuti")} testID="banner-rifiuti">
                <View style={styles.rowBetween}>
                  <View style={styles.rowLeft}>
                    <MaterialCommunityIcons name="truck-outline" size={22} color={colors.warning} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>Ritiro olio e filtri · {stats.ritiro_rifiuti.company}</Text>
                      <Text style={styles.itemSub}>Prenota il ritiro: previsto verso il {fmtDate(stats.ritiro_rifiuti.next_pickup)}</Text>
                    </View>
                  </View>
                  <Badge label={giorniLabel(stats.ritiro_rifiuti.giorni)} tone={stats.ritiro_rifiuti.giorni < 0 ? "error" : "warning"} />
                </View>
              </Card>
            ) : null}
            {(stats.tagliandi ?? []).map((t) => (
              <Card key={t.vehicle_id} onPress={() => router.push(`/veicolo/${t.vehicle_id}`)} testID={`banner-tagliando-${t.vehicle_id}`}>
                <View style={styles.rowBetween}>
                  <View style={styles.rowLeft}>
                    <MaterialCommunityIcons name="wrench-clock" size={22} color={t.km_mancanti <= 0 ? colors.error : colors.warning} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>Tagliando {t.vehicle_name}</Text>
                      <Text style={styles.itemSub}>{t.km_mancanti <= 0 ? `Scaduto da ${Math.abs(t.km_mancanti).toLocaleString("it-IT")} km` : `Mancano ${t.km_mancanti.toLocaleString("it-IT")} km`}</Text>
                    </View>
                  </View>
                  <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
                </View>
              </Card>
            ))}

            {/* Promemoria inventario furgone (non contato da oltre 30 giorni) */}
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

            {/* Fatture scadute */}
            {stats.scadute_count > 0 ? (
              <Card onPress={() => router.push("/fatture")} testID="banner-scadute">
                <View style={styles.rowBetween}>
                  <View style={styles.rowLeft}>
                    <MaterialCommunityIcons name="alert-circle" size={22} color={colors.error} />
                    <View>
                      <Text style={styles.itemTitle}>{stats.scadute_count} fatture scadute</Text>
                      <Text style={styles.itemSub}>{money(eur(stats.scadute_amount))} da recuperare</Text>
                    </View>
                  </View>
                  <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
                </View>
              </Card>
            ) : null}

            {/* Andamento incassi */}
            <View>
              <SectionTitle>Incassi ultimi 6 mesi</SectionTitle>
              <Card testID="dashboard-serie-mensile">
                <View style={styles.barsRow}>
                  {stats.serie_mensile.map((s) => {
                    const isCurrent = s.chiave === currentMonthKey;
                    return (
                      <View key={s.chiave} style={styles.barCol}>
                        <Text style={[styles.barValue, { color: colors.muted }]}>{s.incassato > 0 ? money(eurCompact(s.incassato)) : "—"}</Text>
                        <View style={styles.barSlot}>
                          <View
                            style={[
                              styles.barFill,
                              { height: `${Math.max(4, Math.round((s.incassato / maxSerie) * 100))}%`, backgroundColor: isCurrent ? colors.brandPrimary : colors.surfaceTertiary },
                            ]}
                          />
                        </View>
                        <Text style={[styles.barLabel, { color: isCurrent ? colors.brandPrimary : colors.muted }]}>{s.label}</Text>
                      </View>
                    );
                  })}
                </View>
              </Card>
            </View>

            {/* Prossimi lavori */}
            <View>
              <SectionTitle action={<Text style={styles.link} onPress={() => router.push("/lavori")} testID="dashboard-lavori-tutti">Tutti i lavori</Text>}>
                Prossimi lavori {stats.lavori_oggi > 0 ? `· ${stats.lavori_oggi} oggi` : ""}
              </SectionTitle>
              {stats.prossimi_lavori.length === 0 ? (
                <Card style={styles.centerCard}>
                  <Text style={styles.emptyLine}>Nessun lavoro programmato</Text>
                </Card>
              ) : (
                <View style={styles.listGap}>
                  {stats.prossimi_lavori.map((j) => (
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
                        <View style={{ alignItems: "flex-end", gap: 6 }}>
                          <Badge label={JOB_STATUS_LABELS[j.status] ?? String(j.status)} tone={j.status === "da_fare" ? "neutral" : j.status === "in_corso" ? "info" : "warning"} />
                          {j.price > 0 ? <Text style={styles.price}>{money(eur(j.price))}</Text> : null}
                        </View>
                      </View>
                    </Card>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        )}
        <VoiceFab bottom={bottomChrome + 16} />
      <BrandSheet visible={brandOpen} onClose={() => setBrandOpen(false)} />
      </View>
    </Protected>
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
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  quickRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  quickAction: { flexGrow: 1, minWidth: 100, alignItems: "center", paddingVertical: spacing.md, gap: 6 },
  quickLabel: { fontSize: fontSizes.sm, color: colors.onSurfaceSecondary, fontWeight: "600" },
  listGap: { gap: spacing.sm },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md, flex: 1 },
  itemTitle: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "600" },
  itemSub: { color: colors.muted, fontSize: fontSizes.sm, marginTop: 2 },
  price: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  link: { color: colors.brandPrimary, fontSize: fontSizes.base, fontWeight: "600" },
  barsRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, height: 150 },
  barCol: { flex: 1, alignItems: "center", gap: 6, height: "100%" },
  barSlot: { flex: 1, width: "100%", justifyContent: "flex-end", alignItems: "center" },
  barFill: { width: 24, borderRadius: radius.sm },
  barLabel: { fontSize: fontSizes.sm, fontWeight: "700" },
  barValue: { fontSize: 10 },
  centerCard: { alignItems: "center" },
  emptyLine: { color: colors.muted, fontSize: fontSizes.base },
}));
