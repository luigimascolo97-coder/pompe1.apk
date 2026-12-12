import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, ScrollView, Switch, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import type { Role, User } from "@/src/lib/types";
import { LocalWarehouseCard } from "@/src/components/local-warehouse-card";
import { PinCard } from "@/src/components/pin-card";
import { SettingsSection } from "@/src/components/settings-section";
import { LaborListManager } from "@/src/components/labor-list-manager";
import { ArchiveStatus } from "@/src/components/archive-status";
import { MessageTemplateEditor } from "@/src/components/message-template";
import { GeminiSettings } from "@/src/components/gemini-settings";
import { setPrefs, usePrefs, type Prefs } from "@/src/lib/prefs";

const THEME_LABELS: Record<Prefs["theme"], string> = { dark: "Scuro", light: "Chiaro", tecnico: "Tecnico", contrasto: "Alto contrasto", system: "Automatico" };
const WEIGHT_LABELS: Record<Prefs["weight"], string> = { leggero: "Leggero / Veloce", bilanciato: "Bilanciato", ricco: "Ricco / Moderno" };

const ROLE_LABELS: Record<Role, string> = { admin: "Titolare", tecnico: "Tecnico", dipendente: "Tecnico", amministrazione: "Amministrazione" };
import { Badge, Button, Card, Chip, Header, IconButton, Input, LoadingView, MaterialCommunityIcons, Screen, SectionTitle } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export default function ImpostazioniScreen() {
  return (
    <Protected>
      <Impostazioni />
    </Protected>
  );
}

function Impostazioni() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const isAdmin = user?.role === "admin";
  const prefs = usePrefs();

  const usersQ = useQuery({ queryKey: ["users"], queryFn: () => api.get<User[]>("/api/users"), enabled: isAdmin });

  const toggleUser = useMutation({
    mutationFn: (u: User) => api.patch<User>(`/api/users/${u.id}`, { disabled: !u.disabled }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      toast.show(updated.disabled ? "Utente disattivato" : "Utente riattivato");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);

  return (
    <Screen testID="impostazioni-screen">
      <Header title="Impostazioni" onBack={() => safeBack(router)} />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}>
      <View style={styles.wide}>
      <Card onPress={() => router.push("/officina")} testID="officina-link-card">
        <View style={styles.rowBetween}>
          <View style={[styles.avatar, { backgroundColor: colors.brandTertiary }]}>
            <MaterialCommunityIcons name="garage" size={24} color={colors.onBrandTertiary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>Dati officina</Text>
            <Text style={styles.sub}>Nome, partita IVA, IBAN per fatture e messaggi</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
        </View>
      </Card>

      <SettingsSection title="Aspetto e schermo" sub={`${THEME_LABELS[prefs.theme]} · ${WEIGHT_LABELS[prefs.weight]} · ${prefs.uiSize === "large" ? "Grande" : "Standard"}`} icon="palette-outline" testID="sec-aspetto" defaultOpen>
        <Text style={styles.secLabel}>Tema</Text>
        <View style={styles.chips}>
          {(["dark", "light", "tecnico", "contrasto", "system"] as const).map((t) => (
            <Chip key={t} label={THEME_LABELS[t]} selected={prefs.theme === t} onPress={() => void setPrefs({ theme: t })} testID={`theme-${t}`} />
          ))}
        </View>
        <Text style={styles.sub}>Scuro per l&apos;officina, Chiaro al sole in campo, Tecnico blu-ciano, Alto contrasto per la massima leggibilità; Automatico segue il telefono.</Text>
        <Text style={styles.secLabel}>Peso grafico</Text>
        <View style={styles.chips}>
          {(["leggero", "bilanciato", "ricco"] as const).map((w) => (
            <Chip key={w} label={WEIGHT_LABELS[w]} selected={prefs.weight === w} onPress={() => void setPrefs({ weight: w })} testID={`weight-${w}`} />
          ))}
        </View>
        <Text style={styles.sub}>
          {prefs.weight === "leggero" ? "Niente ombre né animazioni: massima reattività anche su tablet economici." : prefs.weight === "ricco" ? "Ombre morbide, transizioni fluide e micro-animazioni al tocco." : "Ombre leggere e transizioni brevi: il giusto compromesso."}
        </Text>
        <View style={styles.rowBetween}>
          <Text style={[styles.name, { flex: 1, fontSize: fontSizes.base }]}>Animazioni dell&apos;interfaccia</Text>
          <Switch value={prefs.animations} onValueChange={(v) => void setPrefs({ animations: v })} trackColor={{ true: colors.brandPrimary, false: colors.surfaceTertiary }} thumbColor={colors.onSurface} testID="switch-animations" />
        </View>
        <View style={styles.rowBetween}>
          <Text style={[styles.name, { flex: 1, fontSize: fontSizes.base }]}>Vibrazione alla conferma</Text>
          <Switch value={prefs.haptics} onValueChange={(v) => void setPrefs({ haptics: v })} trackColor={{ true: colors.brandPrimary, false: colors.surfaceTertiary }} thumbColor={colors.onSurface} testID="switch-haptics" />
        </View>
        <Text style={styles.secLabel}>Dimensione interfaccia</Text>
        <View style={styles.chips}>
          <Chip label="Standard" selected={prefs.uiSize === "standard"} onPress={() => void setPrefs({ uiSize: "standard" })} testID="size-standard" />
          <Chip label="Grande (tablet / furgone)" selected={prefs.uiSize === "large"} onPress={() => void setPrefs({ uiSize: "large" })} testID="size-large" />
        </View>
      </SettingsSection>

      <SettingsSection title="Lavorazioni e magazzino" sub="Listino lavorazioni rapide · soglia scorte" icon="wrench-outline" testID="sec-lavorazioni">
        <Text style={styles.secLabel}>Listino Lavorazioni Rapide (Arrivato sul posto)</Text>
        <LaborListManager />
        <Text style={styles.secLabel}>Soglia scorta minima</Text>
        <View style={styles.rowBetween}>
          <Text style={[styles.sub, { flex: 1 }]}>Per i ricambi senza scorta minima propria, segnala &quot;sotto scorta&quot; quando ne restano {prefs.minStock} o meno{prefs.minStock === 0 ? " (solo esauriti)" : ""}.</Text>
          <IconButton icon="minus" onPress={() => void setPrefs({ minStock: Math.max(0, prefs.minStock - 1) })} testID="minstock-minus" />
          <Text style={styles.big} testID="minstock-value">{prefs.minStock}</Text>
          <IconButton icon="plus" tone="brand" onPress={() => void setPrefs({ minStock: Math.min(99, prefs.minStock + 1) })} testID="minstock-plus" />
        </View>
      </SettingsSection>

      <SettingsSection title="Promemoria e riepiloghi" sub={prefs.reminderOn ? `Fine giornata alle ${prefs.reminderTime}` : "Promemoria spento"} icon="bell-outline" testID="sec-promemoria">
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>Promemoria fine giornata</Text>
            <Text style={styles.sub}>Dopo l&apos;orario, in Home: lavori in sospeso, pezzi da rimettere nel furgone e cassa.</Text>
          </View>
          <Switch value={prefs.reminderOn} onValueChange={(v) => void setPrefs({ reminderOn: v })} trackColor={{ true: colors.brandPrimary, false: colors.border }} testID="reminder-switch" />
        </View>
        {prefs.reminderOn ? (
          <View style={styles.chips}>
            {["17:30", "18:00", "18:30", "19:00", "19:30", "20:00"].map((t) => (
              <Chip key={t} label={t} selected={prefs.reminderTime === t} onPress={() => void setPrefs({ reminderTime: t })} testID={`reminder-${t}`} />
            ))}
          </View>
        ) : null}
        <Text style={styles.secLabel}>Modello messaggio / riepilogo cliente</Text>
        <MessageTemplateEditor />
      </SettingsSection>

      <SettingsSection title="Diesel AI" sub={prefs.geminiKey || process.env.EXPO_PUBLIC_GEMINI_API_KEY ? "Google Gemini · chiave inserita" : "Google Gemini · manca la chiave"} icon="robot-outline" testID="sec-ai">
        <GeminiSettings />
      </SettingsSection>

      <SettingsSection title="Dati e diagnostica" sub="Backup con foto · esportazioni · stato archivio" icon="database-outline" testID="sec-dati">
        <Text style={styles.secLabel}>Stato Archivio Locale</Text>
        <ArchiveStatus />
        <Button label="Backup e Trasferimento Dati (con foto)" icon="cloud-upload-outline" variant="secondary" onPress={() => router.push("/backup")} testID="link-backup" />
        <Button label="Esporta dati (Excel / PDF)" icon="file-export-outline" variant="secondary" onPress={() => router.push("/esporta")} testID="link-esporta" />
        <Button label="Dashboard economica" icon="chart-areaspline" variant="secondary" onPress={() => router.push("/economia")} testID="link-economia" />
        {isAdmin ? <Button label="Registro attività" icon="clipboard-text-clock-outline" variant="secondary" onPress={() => router.push("/registro")} testID="link-registro" /> : null}
              <Button label="Controllo archivio (doppioni, prezzi, schede incomplete)" icon="check-decagram-outline" variant="secondary" onPress={() => router.push("/controllo")} testID="settings-controllo" />
      </SettingsSection>

      <SettingsSection title="Offline e sicurezza" sub="Accesso diretto · PIN facoltativo · magazzino sul telefono" icon="shield-lock-outline" testID="sec-offline">
        <PinCard />
        <LocalWarehouseCard />
      </SettingsSection>

      {isAdmin ? (
        <SettingsSection title="Gestione utenti" sub={`${(usersQ.data ?? []).length || 1} utenti`} icon="account-group-outline" testID="sec-utenti">
          <Button label="Aggiungi utente" size="sm" icon="plus" onPress={() => setAddOpen(true)} testID="aggiungi-utente-button" />
          {usersQ.isLoading ? (
            <LoadingView label="Caricamento utenti…" />
          ) : usersQ.isError ? (
            <Text style={styles.sub}>Impossibile caricare gli utenti</Text>
          ) : (
            (usersQ.data ?? []).map((u) => (
              <View key={u.id} style={styles.userRow} testID={`user-row-${u.id}`}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.titleRow}>
                    <Text style={styles.name}>{u.name || u.email}</Text>
                    <Badge label={ROLE_LABELS[u.role]} tone={u.role === "admin" ? "brand" : "neutral"} />
                    {u.disabled ? <Badge label="Disattivato" tone="error" testID={`user-disabled-badge-${u.id}`} /> : null}
                  </View>
                  <Text style={styles.sub}>{u.email}</Text>
                </View>
                <IconButton icon="pencil-outline" onPress={() => setEditing(u)} testID={`user-edit-${u.id}`} />
                {u.id !== user?.id ? (
                  <IconButton icon={u.disabled ? "check-circle-outline" : "close-circle-outline"} onPress={() => toggleUser.mutate(u)} testID={`user-toggle-${u.id}`} tone={u.disabled ? "brand" : "danger"} />
                ) : null}
              </View>
            ))
          )}
        </SettingsSection>
      ) : null}

      <Button label="Lab · impostazioni avanzate" icon="flask-outline" variant="secondary" onPress={() => router.push("/lab")} testID="open-lab" />
      <Text style={[styles.sub, { textAlign: "center" }]} testID="app-info-card">
        DieselTech Pro · v1.0 · accesso diretto senza login
      </Text>
      </View>
      </ScrollView>

      <EditUserSheet
        user={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ["users"] });
          setEditing(null);
        }}
      />
      <AddUserSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={() => {
          queryClient.invalidateQueries({ queryKey: ["users"] });
          setAddOpen(false);
        }}
      />
    </Screen>
  );
}

function EditUserSheet({ user, onClose, onSaved }: { user: User | null; onClose: () => void; onSaved: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [username, setUsername] = useState("");
  const [gmail, setGmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("tecnico");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setRole(user?.role === "dipendente" ? "tecnico" : (user?.role ?? "tecnico"));
    setUsername(user?.username ?? "");
    setGmail(user?.google_email ?? "");
    setPassword("");
    setError(null);
  }, [user]);

  const save = useMutation({
    mutationFn: () =>
      api.patch<User>(`/api/users/${user!.id}`, {
        username: username.trim() ? username.trim().toLowerCase() : null,
        google_email: gmail.trim() ? gmail.trim().toLowerCase() : null,
        ...(user?.role !== "admin" ? { role } : {}),
        ...(password ? { password } : {}),
      }),
    onSuccess: () => {
      toast.show("Utente aggiornato");
      onSaved();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const submit = () => {
    if (username.trim() && !/^[a-zA-Z0-9._-]{3,30}$/.test(username.trim())) return setError("Nome utente: 3-30 caratteri, lettere, numeri, punto o trattino");
    if (gmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(gmail.trim())) return setError("Email Google non valida");
    if (password && password.length < 8) return setError("La password deve avere almeno 8 caratteri");
    setError(null);
    save.mutate();
  };

  return (
    <Modal visible={!!user} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <View style={[styles.sheetPanel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="edit-user-sheet">
          <Text style={styles.sheetTitle}>{user?.name || user?.email}</Text>
          <KeyboardAwareScrollView bottomOffset={16} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
            {user?.role !== "admin" ? (
              <View style={{ flexDirection: "row", gap: spacing.xs }}>
                <Chip label="Tecnico" selected={role === "tecnico"} onPress={() => setRole("tecnico")} testID="edit-utente-ruolo-tecnico" />
                <Chip label="Amministrazione" selected={role === "amministrazione"} onPress={() => setRole("amministrazione")} testID="edit-utente-ruolo-amministrazione" />
              </View>
            ) : null}
            <Input label="Nome utente (per accedere senza email)" testID="edit-utente-username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="es. admin" />
            <Input label="Account Google collegato" testID="edit-utente-google" value={gmail} onChangeText={setGmail} keyboardType="email-address" autoCapitalize="none" placeholder="nome@gmail.com" />
            <Text style={styles.sub}>Con l'account Google collegato si entra con "Accedi con Google", senza password.</Text>
            <Input label="Nuova password (lascia vuoto per non cambiarla)" testID="edit-utente-password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" placeholder="••••••••" />
            {error ? <Text style={styles.errorText} testID="edit-utente-error">{error}</Text> : null}
          </KeyboardAwareScrollView>
          <View style={styles.sheetActions}>
            <Button label="Annulla" variant="secondary" onPress={onClose} testID="edit-utente-cancel" style={{ flex: 1 }} />
            <Button label="Salva" onPress={submit} loading={save.isPending} testID="edit-utente-save" style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function AddUserSheet({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("tecnico");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => api.post<User>("/api/users", { name: name.trim(), email: email.trim(), password, role }),
    onSuccess: (u) => {
      toast.show(`Utente ${u.email} creato`);
      setName("");
      setEmail("");
      setPassword("");
      setRole("tecnico");
      setError(null);
      onCreated();
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Errore creazione utente";
      setError(msg);
    },
  });

  const submit = () => {
    if (!email.trim() || !password) {
      setError("Email e password sono obbligatorie");
      return;
    }
    if (password.length < 8) {
      setError("La password deve avere almeno 8 caratteri");
      return;
    }
    setError(null);
    create.mutate();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <View style={[styles.sheetPanel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
          <Text style={styles.sheetTitle}>Nuovo utente</Text>
          <KeyboardAwareScrollView bottomOffset={16} keyboardShouldPersistTaps="handled">
            <Input label="Nome" testID="nuovo-utente-input-nome" value={name} onChangeText={setName} placeholder="Es. Gianni Bianchi" />
            <Input label="Email *" testID="nuovo-utente-input-email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="nome@officina.it" />
            <Input label="Password * (min 8 caratteri)" testID="nuovo-utente-input-password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" placeholder="••••••••" />
            <View style={{ gap: spacing.sm, marginVertical: spacing.md }}>
              <Text style={styles.label}>Ruolo</Text>
              <View style={styles.chipWrap}>
                <Chip label="Tecnico" selected={role === "tecnico"} onPress={() => setRole("tecnico")} testID="nuovo-utente-ruolo-tecnico" />
                <Chip label="Amministrazione" selected={role === "amministrazione"} onPress={() => setRole("amministrazione")} testID="nuovo-utente-ruolo-amministrazione" />
                <Chip label="Titolare" selected={role === "admin"} onPress={() => setRole("admin")} testID="nuovo-utente-ruolo-admin" />
              </View>
            </View>
            {error ? <Text style={styles.errorText} testID="nuovo-utente-error">{error}</Text> : null}
          </KeyboardAwareScrollView>
          <View style={styles.sheetActions}>
            <Button label="Annulla" variant="secondary" onPress={onClose} testID="nuovo-utente-cancel-button" style={{ flex: 1 }} />
            <Button label="Crea utente" onPress={submit} loading={create.isPending} testID="nuovo-utente-save-button" style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  scroll: { padding: spacing.lg },
  wide: { width: "100%", maxWidth: 820, alignSelf: "center", gap: spacing.md },
  secLabel: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  big: { minWidth: 36, textAlign: "center", fontFamily: fonts.displayBold, fontSize: 26, color: colors.onSurface },
  userRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider },
  accountRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  avatar: { width: 52, height: 52, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  name: { color: colors.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" },
  emptyCard: { alignItems: "center", paddingVertical: spacing.lg },
  label: { fontSize: fontSizes.sm, color: colors.muted, fontWeight: "600" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  errorText: { color: colors.error, fontSize: fontSizes.sm },
  sheetOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  sheetPanel: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1, paddingTop: spacing.lg, paddingHorizontal: spacing.lg, gap: spacing.md, maxHeight: "90%", paddingBottom: spacing.xxxl },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: fontSizes.xl, color: colors.onSurface, textTransform: "uppercase" },
  sheetActions: { flexDirection: "row", gap: spacing.md, paddingTop: spacing.sm },
}));
