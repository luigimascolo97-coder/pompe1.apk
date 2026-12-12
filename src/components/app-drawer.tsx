// Menu laterale a scomparsa: officina e anno in alto, ricerca, sezioni raggruppate con contatori. Unico punto di accesso alle sezioni secondarie. Si apre dal tasto ☰ nelle schermate principali.
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter } from "expo-router";
import { useState, useSyncExternalStore } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopLogo, useLogoUrl, useSettings } from "@/src/components/brand";
import { api } from "@/src/lib/api";
import { useAuth } from "@/src/lib/auth";
import type { DashboardStats } from "@/src/lib/types";
import { countIssues } from "@/src/local/quality";
import { IconButton, MaterialCommunityIcons } from "@/src/components/ui";
import { YearChips } from "@/src/components/year-chips";
import { useLab } from "@/src/lib/lab";
import { useYear } from "@/src/lib/year";
import { makeStyles, spacing, fonts, fontSizes, radius, useLook, useTheme } from "@/src/theme";

let open = false;
const listeners = new Set<() => void>();
const set = (v: boolean) => {
  open = v;
  listeners.forEach((l) => l());
};
export const openDrawer = () => set(true);
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

// il parametro t forza il Magazzino a rileggere il deposito richiesto
const target = (to: string) => (to.includes("?") ? `${to}&t=${Date.now()}` : to);

interface Item { id: string; icon: string; label: string; to: string; badge?: number; tone?: "error" | "warning"; admin?: boolean; words?: string }
interface Group { title: string; items: Item[] }

export function AppDrawer() {
  const visible = useSyncExternalStore(subscribe, () => open, () => open);
  const styles = useStyles();
  const { colors } = useTheme();
  const look = useLook();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const path = usePathname();
  const year = useYear();
  const l = useLab();
  const big = !!l.drawerBig;
  const [searchOpen, setSearchOpen] = useState(false);
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const settingsQ = useSettings();
  const logoUrl = useLogoUrl(settingsQ.data);
  // numeri accanto alle voci: letti dal telefono solo a menu aperto
  const statsQ = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<DashboardStats>("/api/stats/dashboard"), enabled: visible });
  const issuesQ = useQuery({ queryKey: ["archive-check-count"], queryFn: countIssues, staleTime: 60_000, enabled: visible });
  const cashQ = useQuery({ queryKey: ["cash"], queryFn: () => api.get<{ reminders: { due: boolean }[]; proposal: unknown }>("/api/cash"), enabled: visible });
  const sospesi = statsQ.data?.lavori_sospesi?.length ?? 0;
  const cash = (cashQ.data?.reminders.filter((r) => r.due).length ?? 0) + (cashQ.data?.proposal ? 1 : 0);
  const admin = user?.role === "admin" || user?.role === "amministrazione";

  const groups: Group[] = [
    { title: "Lavoro", items: [
      { id: "home", icon: "home-variant-outline", label: "Home", to: "/" },
      { id: "lavori", icon: "wrench-outline", label: "Lavori", to: "/lavori", words: "ordini officina" },
      { id: "nuovo-lavoro", icon: "plus-circle-outline", label: "Nuovo lavoro officina", to: "/lavoro/nuova" },
      { id: "campo", icon: "tractor-variant", label: "Lavori sul campo", to: "/campo", badge: sospesi, tone: "warning", words: "sospesi intervento" },
      { id: "calendario", icon: "calendar-month-outline", label: "Calendario", to: "/calendario" },
    ] },
    { title: "Magazzino", items: [
      { id: "officina", icon: "warehouse", label: "Officina", to: "/magazzino?w=officina", words: "magazzino ricambi" },
      { id: "furgone", icon: "van-utility", label: "Furgone aziendale", to: "/magazzino?w=furgone", words: "magazzino ricambi" },
      { id: "scorte", icon: "package-variant-closed-remove", label: "Scorte basse e ordini", to: "/scorte", badge: statsQ.data?.scorte_basse_count ?? 0, tone: "error" },
      { id: "equivalenti", icon: "link-variant", label: "Equivalenti", to: "/equivalenti", words: "intercambiabili" },
      { id: "carica-fattura", icon: "file-document-outline", label: "Carica fattura", to: "/importa-fattura", words: "bolla ddt" },
    ] },
    { title: "Diesel AI e tecnica", items: [
      { id: "ai", icon: "robot-happy-outline", label: "Diesel AI", to: "/ai", words: "gemini chat assistente" },
      { id: "eobd", icon: "engine", label: "EOBD", to: "/eobd", words: "codici errore centralina dtc spia motore auto diagnosi" },
      { id: "tarature", icon: "file-table-outline", label: "Tarature", to: "/tarature", words: "pompe slide teoria" },
      { id: "comparazioni", icon: "table-search", label: "Comparazioni", to: "/comparazioni", words: "pompanti equivalenze corrispondenze applicazioni codici tabelle iniettori" },
      { id: "guasti", icon: "car-wrench", label: "Guasti e soluzioni", to: "/storico-guasti", words: "memoria storico" },
      { id: "grafici", icon: "chart-box-outline", label: "Grafici AI", to: "/grafici" },
    ] },
    { title: "Anagrafiche", items: [
      { id: "anagrafiche", icon: "card-account-details-outline", label: "Tutte le anagrafiche", to: "/anagrafiche" },
      { id: "clienti", icon: "account-multiple-outline", label: "Clienti", to: "/clienti" },
      { id: "fornitori", icon: "truck-delivery-outline", label: "Fornitori", to: "/fornitori", words: "listino ricambisti" },
      { id: "mezzi", icon: "truck-outline", label: "Mezzi e veicoli", to: "/flotta", words: "flotta bollo revisione assicurazione scadenze" },
    ] },
    { title: `Conti ${year}`, items: [
      { id: "entrate-uscite", icon: "swap-vertical-bold", label: "Entrate / Uscite", to: "/entrate-uscite", words: "fatture aruba" },
      { id: "cassa", icon: "wallet-outline", label: "Cassa e portafogli", to: "/cassa", badge: cash, tone: "error", words: "incassi promemoria" },
      { id: "spese", icon: "cash-multiple", label: "Spese", to: "/spese" },
      { id: "piano-spese", icon: "chart-bar", label: "Piano spese", to: "/piano-spese", words: "scadenze anno" },
      { id: "economia", icon: "chart-areaspline", label: "Economia", to: "/economia", admin: true, words: "margini fatturato" },
    ] },
    { title: "Servizi", items: [
      { id: "servizi", icon: "recycle", label: "Servizi officina", to: "/servizi", words: "ecologia de vita rifiuti olio esausto filtri" },
      { id: "registro", icon: "oil", label: "Registro olio e filtri", to: "/rifiuti", words: "carico scarico ritiro" },
    ] },
    { title: "Archivio", items: [
      { id: "controllo", icon: "check-decagram-outline", label: "Controllo archivio", to: "/controllo", badge: issuesQ.data ?? 0, tone: "error" },
      { id: "backup", icon: "database-export-outline", label: "Backup e scambio dati", to: "/backup", words: "json wifi esporta importa" },
      { id: "lab", icon: "flask-outline", label: "Lab · impostazioni avanzate", to: "/lab", words: "interruttori temi colori profili privacy smanettone" },
      { id: "impostazioni", icon: "cog-outline", label: "Impostazioni", to: "/impostazioni", words: "tema gemini modello" },
    ] },
  ];
  const q = search.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, items: g.items.filter((it) => (!it.admin || admin) && (!q || `${it.label} ${it.words ?? ""} ${g.title}`.toLowerCase().includes(q))) }))
    .filter((g) => g.items.length);

  const close = () => {
    set(false);
    setSearch("");
  };
  const go = (it: Item) => {
    close();
    router.push(target(it.to) as never);
  };
  return (
    <Modal visible={visible} transparent animationType={look.motion ? "fade" : "none"} onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={[styles.panel, { paddingTop: insets.top + spacing.md, paddingBottom: insets.bottom + spacing.sm }]} testID="app-drawer">
          <View style={styles.head}>
            <ShopLogo uri={logoUrl} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>{settingsQ.data?.name?.trim() || "Officina"}</Text>
              <Text style={styles.sub} numberOfLines={1} testID="drawer-user">{user ? (user.role === "admin" ? "Titolare" : "Meccanico") : ""} · Anno {year}</Text>
            </View>
            <IconButton icon="close" onPress={close} testID="drawer-close" />
          </View>
          <YearChips testID="drawer-year" />
          {!l.drawerSearch && !searchOpen ? (
            <Pressable onPress={() => setSearchOpen(true)} style={styles.item} testID="drawer-search-open">
              <MaterialCommunityIcons name="magnify" size={20} color={colors.muted} />
              <Text style={styles.sub}>Cerca una sezione…</Text>
            </Pressable>
          ) : (
          <View style={styles.search}>
            <MaterialCommunityIcons name="magnify" size={20} color={colors.muted} />
            <TextInput value={search} onChangeText={setSearch} placeholder="Cerca una sezione…" placeholderTextColor={colors.muted} style={styles.searchInput} autoCorrect={false} testID="drawer-search" />
            {search ? <Pressable onPress={() => setSearch("")} hitSlop={12} testID="drawer-search-clear"><MaterialCommunityIcons name="close-circle" size={20} color={colors.muted} /></Pressable> : null}
          </View>
          )}
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.md }}>
            {shown.length === 0 ? <Text style={[styles.sub, { padding: spacing.md }]} testID="drawer-empty">Nessuna sezione trovata.</Text> : null}
            {shown.map((g) => (
              <View key={g.title}>
                <Text style={styles.group}>{g.title}</Text>
                {g.items.map((it) => {
                  const active = it.to.split("?")[0] === path && !it.to.includes("?");
                  return (
                    <Pressable key={it.id} onPress={() => go(it)} testID={`drawer-${it.id}`} style={({ pressed }) => [styles.item, big && { minHeight: 56 }, active && { backgroundColor: colors.surfaceTertiary }, pressed && { opacity: 0.7 }]}>
                      <MaterialCommunityIcons name={it.icon as never} size={big ? 30 : 22} color={active ? colors.brandPrimary : colors.onSurfaceSecondary} />
                      <Text style={[styles.label, active && { color: colors.brandPrimary }]} numberOfLines={1}>{it.label}</Text>
                      {it.badge && !l.drawerNoBadges ? (
                        <View style={[styles.badge, { backgroundColor: it.tone === "warning" ? colors.warning : colors.error }]} testID={`drawer-${it.id}-badge`}>
                          <Text style={[styles.badgeText, { color: colors.onBrandPrimary }]}>{it.badge}</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
          <Text style={styles.foot}>Versione 3.3 Hulking Pro · dati sul telefono</Text>
        </View>
        <Pressable style={{ flex: 1 }} onPress={close} testID="drawer-backdrop" />
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  overlay: { flex: 1, flexDirection: "row", backgroundColor: "rgba(0,0,0,0.55)" },
  panel: { width: "84%", maxWidth: 350, backgroundColor: c.surfaceSecondary, borderRightWidth: 1, borderRightColor: c.border, paddingHorizontal: spacing.md, gap: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { fontFamily: fonts.displayBold, fontSize: fontSizes.xl, color: c.onSurface },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  search: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: 44, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary, borderWidth: 1, borderColor: c.border },
  searchInput: { flex: 1, color: c.onSurface, fontSize: fontSizes.base, paddingVertical: 0 },
  group: { color: c.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.8, marginTop: spacing.md, marginBottom: 2, paddingHorizontal: spacing.sm },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 46, paddingHorizontal: spacing.sm, borderRadius: radius.md },
  label: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "600", flex: 1 },
  badge: { minWidth: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { fontSize: 12, fontWeight: "800" },
  foot: { color: c.muted, fontSize: 11, textAlign: "center" },
}));
