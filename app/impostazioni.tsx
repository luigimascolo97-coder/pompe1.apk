import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { safeBack } from "@/src/navigation";
import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import type { Role, User } from "@/src/lib/types";
import { LocalWarehouseCard } from "@/src/components/local-warehouse-card";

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
  const { user, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const isAdmin = user?.role === "admin";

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

  const doLogout = async () => {
    await signOut();
    router.replace("/login");
  };

  return (
    <Screen testID="impostazioni-screen">
      <Header title="Impostazioni" onBack={() => safeBack(router)} />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}>
      <SectionTitle>Account</SectionTitle>
      <Card testID="account-card">
        <View style={styles.accountRow}>
          <View style={[styles.avatar, { backgroundColor: colors.brandTertiary }]}>
            <MaterialCommunityIcons name="account" size={26} color={colors.onBrandTertiary} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>{user?.name || user?.email}</Text>
            <Text style={styles.sub}>{user?.email}</Text>
            <Badge label={ROLE_LABELS[user?.role ?? "tecnico"]} tone="brand" testID="account-role-badge" />
          </View>
        </View>
      </Card>

      {isAdmin ? (
        <View>
          <SectionTitle action={<Button label="Aggiungi utente" size="sm" icon="plus" onPress={() => setAddOpen(true)} testID="aggiungi-utente-button" />}>
            Gestione utenti
          </SectionTitle>
          {usersQ.isLoading ? (
            <LoadingView label="Caricamento utenti…" />
          ) : usersQ.isError ? (
            <Card style={styles.emptyCard}>
              <Text style={styles.sub}>Impossibile caricare gli utenti</Text>
            </Card>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {(usersQ.data ?? []).map((u) => (
                <Card key={u.id} testID={`user-row-${u.id}`}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.titleRow}>
                        <Text style={styles.name}>{u.name || u.email}</Text>
                        <Badge label={ROLE_LABELS[u.role]} tone={u.role === "admin" ? "brand" : "neutral"} />
                        {u.disabled ? <Badge label="Disattivato" tone="error" testID={`user-disabled-badge-${u.id}`} /> : null}
                      </View>
                      <Text style={styles.sub}>{u.email}</Text>
                      {u.username ? <Text style={styles.sub}>Nome utente: {u.username}</Text> : null}
                      {u.google_email ? <Text style={styles.sub} testID={`user-google-${u.id}`}>Google: {u.google_email}</Text> : null}
                    </View>
                    <IconButton icon="pencil-outline" onPress={() => setEditing(u)} testID={`user-edit-${u.id}`} />
                    {u.id !== user?.id ? (
                      <IconButton
                        icon={u.disabled ? "check-circle-outline" : "close-circle-outline"}
                        onPress={() => toggleUser.mutate(u)}
                        testID={`user-toggle-${u.id}`}
                        tone={u.disabled ? "brand" : "danger"}
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
            </View>
          )}
        </View>
      ) : null}

      <SectionTitle>Officina</SectionTitle>
      <Card onPress={() => router.push("/officina")} testID="officina-link-card">
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>Dati officina</Text>
            <Text style={styles.sub}>Nome, partita IVA, IBAN per fatture e promemoria</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
        </View>
      </Card>

      {user?.role === "admin" || user?.role === "amministrazione" ? (
        <>
          <SectionTitle>Gestione</SectionTitle>
          <View style={{ gap: spacing.sm }}>
            <Button label="Dashboard economica" icon="chart-areaspline" variant="secondary" onPress={() => router.push("/economia")} testID="link-economia" />
            <Button label="Esporta dati (Excel / PDF)" icon="file-export-outline" variant="secondary" onPress={() => router.push("/esporta")} testID="link-esporta" />
            {user?.role === "admin" ? <Button label="Registro attività" icon="clipboard-text-clock-outline" variant="secondary" onPress={() => router.push("/registro")} testID="link-registro" /> : null}
            {user?.role === "admin" ? <Button label="Backup e ripristino" icon="cloud-upload-outline" variant="secondary" onPress={() => router.push("/backup")} testID="link-backup" /> : null}
          </View>
        </>
      ) : null}
      <SectionTitle>Offline</SectionTitle>
      <LocalWarehouseCard />
      <SectionTitle>App</SectionTitle>
      <Card testID="app-info-card">
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.name}>DieselTech Pro</Text>
            <Text style={styles.sub}>Gestione officina pompe & iniettori · v1.0</Text>
          </View>
          <MaterialCommunityIcons name="wrench" size={22} color={colors.brandPrimary} />
        </View>
      </Card>

      <Button label="Esci dall'account" icon="logout" variant="danger" onPress={doLogout} testID="logout-button" style={{ marginTop: spacing.md }} />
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
  scroll: { padding: spacing.lg, gap: spacing.lg },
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
