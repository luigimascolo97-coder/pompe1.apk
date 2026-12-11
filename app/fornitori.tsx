import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  FlatList,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  Switch,
  Text,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import type { Supplier } from "@/src/lib/types";
import { waNumber } from "@/src/lib/whatsapp";
import { safeBack } from "@/src/navigation";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FAB,
  Header,
  IconButton,
  Input,
  LoadingView,
  MaterialCommunityIcons,
  Screen,
} from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import {
  makeStyles,
  spacing,
  fonts,
  fontSizes,
  radius,
  useTheme,
} from "@/src/theme";

const EMPTY = { name: "", phone: "", email: "", contact: "", notes: "", expense_category: "", primary: false };

export default function FornitoriRoute() {
  return (
    <Protected>
      <Fornitori />
    </Protected>
  );
}

function Fornitori() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Supplier | null>(null);

  const q = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api.get<Supplier[]>("/api/suppliers"),
  });
  const list = q.data ?? [];

  const open = (s: Supplier | "new") => {
    setEditing(s);
    setError(null);
    setForm(
      s === "new"
        ? EMPTY
        : {
            name: s.name,
            phone: s.phone,
            email: s.email,
            contact: s.contact,
            notes: s.notes,
            expense_category: s.expense_category ?? "",
            primary: !!s.primary,
          },
    );
  };
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    queryClient.invalidateQueries({ queryKey: ["supplier-orders"] });
    queryClient.invalidateQueries({ queryKey: ["parts"] });
  };

  const save = useMutation({
    mutationFn: () =>
      editing === "new"
        ? api.post<Supplier>("/api/suppliers", form)
        : api.put<Supplier>(
            `/api/suppliers/${encodeURIComponent((editing as Supplier).key)}`,
            form,
          ),
    onSuccess: () => {
      refresh();
      toast.show(
        editing === "new" ? "Fornitore aggiunto" : "Fornitore aggiornato",
      );
      setEditing(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const remove = useMutation({
    mutationFn: (s: Supplier) =>
      api.delete(`/api/suppliers/${encodeURIComponent(s.key)}`),
    onSuccess: () => {
      refresh();
      setToDelete(null);
      toast.show("Fornitore eliminato");
    },
    onError: (e) =>
      toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const submit = () => {
    if (!form.name.trim()) return setError("Inserisci il nome del fornitore");
    setError(null);
    save.mutate();
  };
  const set = (k: Exclude<keyof typeof EMPTY, "primary">) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setError(null);
  };

  return (
    <Screen testID="fornitori-screen">
      <Header
        title="Fornitori"
        subtitle={`${list.length} ${list.length === 1 ? "fornitore" : "fornitori"} · ricambisti, ferramenta, utenze e servizi`}
        onBack={() => safeBack(router)}
        right={<Button label="Listino" icon="book-open-variant" size="sm" variant="secondary" onPress={() => router.push("/listino")} testID="fornitori-listino" />}
      />
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner
          message="Impossibile caricare i fornitori"
          onRetry={() => q.refetch()}
        />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(s) => s.key}
          contentContainerStyle={{
            padding: spacing.lg,
            gap: spacing.sm,
            paddingBottom: insets.bottom + 120,
          }}
          refreshControl={
            <RefreshControl
              refreshing={q.isRefetching}
              onRefresh={() => {
                q.refetch();
              }}
              tintColor={colors.brandPrimary}
            />
          }
          renderItem={({ item }) => (
            <View style={styles.rowWrap}>
              <Card
                onPress={() => open(item)}
                style={{ flex: 1 }}
                testID={`fornitore-row-${item.key.replace(/[^a-z0-9]+/gi, "-")}`}
              >
                <View style={styles.row}>
                  <MaterialCommunityIcons
                    name="truck-delivery-outline"
                    size={26}
                    color={colors.brandPrimary}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={styles.badges}>
                      <Text style={styles.name}>{item.name}</Text>
                      {item.primary ? <Badge label="★ Principale" tone="brand" testID={`fornitore-primary-${item.key.replace(/[^a-z0-9]+/gi, "-")}`} /> : null}
                    </View>
                    {item.notes ? (
                      <Text style={styles.sub} numberOfLines={1}>
                        {item.notes}
                      </Text>
                    ) : null}
                    <Text style={styles.sub} numberOfLines={1}>
                      {[item.contact, item.phone, item.email]
                        .filter(Boolean)
                        .join(" · ") ||
                        (item.saved
                          ? "Nessun contatto"
                          : "Da completare: tocca per aggiungere i contatti")}
                    </Text>
                    <View style={styles.badges}>
                      <Badge
                        label={`${item.parts_count} ricambi`}
                        tone="neutral"
                      />
                      {item.low_count ? (
                        <Badge
                          label={`${item.low_count} sotto scorta`}
                          tone="warning"
                        />
                      ) : null}
                    </View>
                  </View>
                </View>
              </Card>
              {item.phone ? (
                <IconButton
                  icon="whatsapp"
                  tone="brand"
                  onPress={() =>
                    Linking.openURL(`https://wa.me/${waNumber(item.phone)}`)
                  }
                  testID={`fornitore-wa-${item.key.replace(/[^a-z0-9]+/gi, "-")}`}
                />
              ) : null}
            </View>
          )}
          ListEmptyComponent={
            <EmptyState
              icon="truck-delivery-outline"
              title="Nessun fornitore"
              message="Aggiungi i tuoi fornitori con telefono ed email per ordinare più in fretta"
              testID="fornitori-empty"
            />
          }
        />
      )}
      <FAB
        label="Nuovo fornitore"
        icon="plus"
        onPress={() => open("new")}
        bottom={insets.bottom + 16}
        testID="fornitore-add-fab"
      />

      <Modal
        visible={!!editing}
        transparent
        animationType="slide"
        onRequestClose={() => setEditing(null)}
      >
        <View style={styles.overlay}>
          <View
            style={[
              styles.panel,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
                paddingBottom: insets.bottom + spacing.lg,
              },
            ]}
            testID="fornitore-sheet"
          >
            <KeyboardAwareScrollView
              contentContainerStyle={{ gap: spacing.md }}
              bottomOffset={24}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.title}>
                {editing === "new" ? "Nuovo fornitore" : "Modifica fornitore"}
              </Text>
              <Input
                label="Nome *"
                testID="fornitore-input-nome"
                value={form.name}
                onChangeText={set("name")}
                placeholder="Es. Bosch Diesel Center"
              />
              <Input
                label="Referente"
                testID="fornitore-input-referente"
                value={form.contact}
                onChangeText={set("contact")}
                placeholder="Es. Marco"
              />
              <Input
                label="Telefono / WhatsApp"
                testID="fornitore-input-telefono"
                value={form.phone}
                onChangeText={set("phone")}
                keyboardType="phone-pad"
              />
              <Input
                label="Email"
                testID="fornitore-input-email"
                value={form.email}
                onChangeText={set("email")}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <Input
                label="Note"
                testID="fornitore-input-note"
                value={form.notes}
                onChangeText={set("notes")}
                multiline
                placeholder="Orari, condizioni, sconti…"
              />
              <Input
                label="Categoria in Spese"
                testID="fornitore-input-categoria"
                value={form.expense_category}
                onChangeText={set("expense_category")}
                placeholder="Es. Fornitori, Corrente, Internet, Commercialista"
              />
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>Fornitore principale</Text>
                  <Text style={styles.sub}>Compare per primo negli elenchi e nelle spese</Text>
                </View>
                <Switch
                  value={form.primary}
                  onValueChange={(v) => setForm((f) => ({ ...f, primary: v }))}
                  testID="fornitore-primary-switch"
                  trackColor={{ true: colors.brandPrimary, false: colors.border }}
                />
              </View>
              {editing !== "new" &&
              editing &&
              form.name.trim() &&
              form.name.trim() !== editing.name ? (
                <Text style={styles.sub}>
                  Il nuovo nome verrà aggiornato anche su tutti i ricambi di
                  questo fornitore.
                </Text>
              ) : null}
              {error ? (
                <Text style={styles.error} testID="fornitore-error">
                  {error}
                </Text>
              ) : null}
              <View style={styles.actions}>
                <Button
                  label="Annulla"
                  variant="secondary"
                  size="sm"
                  onPress={() => setEditing(null)}
                  testID="fornitore-cancel-button"
                  style={{ flex: 1 }}
                />
                <Button
                  label="Salva"
                  icon="content-save"
                  size="sm"
                  onPress={submit}
                  loading={save.isPending}
                  testID="fornitore-save-button"
                  style={{ flex: 1 }}
                />
              </View>
              {editing !== "new" && editing?.saved ? (
                <Button
                  label="Elimina fornitore"
                  icon="trash-can-outline"
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    setToDelete(editing);
                    setEditing(null);
                  }}
                  testID="fornitore-delete-button"
                />
              ) : null}
            </KeyboardAwareScrollView>
          </View>
        </View>
      </Modal>
      <ConfirmDialog
        visible={!!toDelete}
        title="Eliminare il fornitore?"
        message="Vengono cancellati i contatti; i ricambi mantengono il nome del fornitore."
        confirmLabel="Elimina"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
        loading={remove.isPending}
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowWrap: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: {
    color: colors.onSurface,
    fontSize: fontSizes.base,
    fontWeight: "700",
  },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  badges: { flexDirection: "row", gap: spacing.xs, marginTop: 2 },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "flex-end",
  },
  panel: {
    maxHeight: Platform.OS === "web" ? "90%" : "92%",
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  title: {
    color: colors.onSurface,
    fontFamily: fonts.displayBold,
    fontSize: fontSizes.xl,
    textTransform: "uppercase",
  },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48 },
}));
