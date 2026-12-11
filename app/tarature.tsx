import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Modal, Pressable, RefreshControl, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected, useAuth } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { authHeaders, openCalibration, openLocalRef, readError } from "@/src/lib/files";
import { saveCalLocal } from "@/src/local/offline-calc";
import { keepTechFile } from "@/src/local/techdocs";
import { shareAuthedFile } from "@/src/lib/share-file";
import { safeBack } from "@/src/navigation";
import { uploadForm } from "@/src/utils/upload";
import { Button, Chip, ChipRow, ConfirmDialog, EmptyState, ErrorBanner, FAB, Header, IconButton, Input, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { KeepAwake } from "@/src/components/keep-awake";
import { TechArchive } from "@/src/components/tech-archive";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface Calibration {
  id: string;
  pump_code: string;
  title: string;
  brand: string;
  notes: string;
  file_name: string;
  mime: string;
  size: number;
  local_ref?: string;
}

const TYPES = ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];

export default function TaratureRoute() {
  return (
    <Protected>
      <Tarature />
    </Protected>
  );
}

function Tarature() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const { tab: tabParam, q: qParam } = useLocalSearchParams<{ tab?: string; q?: string }>();
  const [tab, setTab] = useState<"correnti" | "storiche" | "teoria">(tabParam === "storiche" || tabParam === "teoria" ? tabParam : "correnti");
  // aperta dal lavoro con ?code=: apre subito il caricamento con il codice pompa già compilato
  const { code: codeParam } = useLocalSearchParams<{ code?: string }>();
  const [uploadOpen, setUploadOpen] = useState(!!codeParam);
  const [toDelete, setToDelete] = useState<Calibration | null>(null);
  const [editing, setEditing] = useState<Calibration | null>(null);
  const isAdmin = useAuth().user?.role === "admin";
  const [sharing, setSharing] = useState<string | null>(null);
  const share = async (c: Calibration, mode: "share" | "save") => {
    setSharing(`${c.id}-${mode}`);
    try {
      if (c.local_ref) {
        await openLocalRef(c.local_ref, c.mime, `Taratura ${c.pump_code}`);
        return;
      }
      const r = await shareAuthedFile(`/api/calibrations/${c.id}/file`, c.file_name || `taratura-${c.pump_code}`, c.mime, mode, `Taratura ${c.pump_code}`);
      if (r === "downloaded") toast.show("File scaricato");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Condivisione non riuscita", "error");
    } finally {
      setSharing(null);
    }
  };

  const q = useQuery({ queryKey: ["calibrations"], queryFn: () => api.get<Calibration[]>("/api/calibrations") });
  const filtered = useMemo(() => {
    const s = search.trim().toUpperCase().replace(/\s+/g, "");
    if (!s) return q.data ?? [];
    return (q.data ?? []).filter((c) => [c.pump_code, c.title.toUpperCase(), c.brand.toUpperCase(), (c.notes ?? "").toUpperCase()].some((f) => f.replace(/\s+/g, "").includes(s)));
  }, [q.data, search]);

  const del = useMutation({
    mutationFn: (id: string) => api.delete(`/api/calibrations/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["calibrations"] });
      toast.show("Tabella eliminata");
      setToDelete(null);
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  return (
    <Screen testID="tarature-screen">
      <KeepAwake />
      <Header title="Tarature" subtitle={tab !== "correnti" ? (tab === "storiche" ? "Tarature storiche da slide e documenti" : "Teoria e documenti pompe / iniettori") : search.trim() ? `${filtered.length} di ${q.data?.length ?? 0} tabelle` : `${q.data?.length ?? 0} tabelle · ordinate per codice pompa`} onBack={() => safeBack(router)} />
      <ChipRow>
        <Chip label="Correnti" selected={tab === "correnti"} onPress={() => setTab("correnti")} testID="tarature-tab-correnti" />
        <Chip label="Storiche (slide)" selected={tab === "storiche"} onPress={() => setTab("storiche")} testID="tarature-tab-storiche" />
        <Chip label="Teoria e documenti" selected={tab === "teoria"} onPress={() => setTab("teoria")} testID="tarature-tab-teoria" />
      </ChipRow>
      {tab !== "correnti" ? <TechArchive key={tab} kind={tab === "storiche" ? "storica" : "teoria"} initialSearch={tab === tabParam ? qParam ?? "" : ""} /> : <>
      <View style={styles.searchWrap}>
        <Input testID="tarature-search-input" placeholder="Cerca codice pompa (es. 3942F210)" value={search} onChangeText={setSearch} autoCapitalize="characters" clearButtonMode="while-editing" />
      </View>
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorBanner message="Tarature non pronte: tocca Riprova" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 120 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          renderItem={({ item }) => (
            <View style={styles.row} testID={`taratura-row-${item.pump_code}`}>
              <Pressable style={styles.rowMain} onPress={() => openCalibration(item).catch((e) => toast.show(e instanceof Error ? e.message : "File non disponibile", "error"))} testID={`taratura-open-${item.id}`} accessibilityRole="button">
                <MaterialCommunityIcons name={item.mime === "application/pdf" ? "file-pdf-box" : "file-word-box"} size={32} color={item.mime === "application/pdf" ? colors.error : colors.info} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.code}>{item.pump_code}</Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {[item.brand, item.title].filter(Boolean).join(" · ") || item.file_name}
                  </Text>
                  {item.notes ? (
                    <Text style={styles.sub} numberOfLines={2}>
                      {item.notes}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
              <IconButton icon={sharing === `${item.id}-save` ? "progress-download" : "download"} onPress={() => share(item, "save")} testID={`taratura-download-${item.id}`} />
              <IconButton icon={sharing === `${item.id}-share` ? "progress-upload" : "share-variant"} tone="brand" onPress={() => share(item, "share")} testID={`taratura-share-${item.id}`} />
              <IconButton icon="pencil" onPress={() => setEditing(item)} testID={`taratura-edit-${item.id}`} />
              {isAdmin ? <IconButton icon="trash-can-outline" onPress={() => setToDelete(item)} tone="danger" testID={`taratura-delete-${item.id}`} /> : null}
            </View>
          )}
          ListEmptyComponent={
            <EmptyState
              icon="file-table-outline"
              title={search ? "Nessuna tabella per questo codice" : "Nessuna tabella di taratura"}
              message={search ? undefined : "Carica le tabelle in PDF o Word: le trovi ordinate per codice pompa"}
              actionLabel={search ? undefined : "Carica tabella"}
              onAction={search ? undefined : () => setUploadOpen(true)}
              testID="tarature-empty"
            />
          }
        />
      )}
      <FAB label="Carica tabella" icon="upload" onPress={() => setUploadOpen(true)} bottom={insets.bottom + 16} testID="tarature-upload-fab" />
      <UploadSheet
        visible={uploadOpen || !!editing}
        editing={editing}
        initialCode={codeParam ?? ""}
        onClose={() => {
          setUploadOpen(false);
          setEditing(null);
        }}
      />
      <ConfirmDialog
        visible={!!toDelete}
        title="Eliminare la tabella?"
        message={`La tabella del codice ${toDelete?.pump_code ?? ""} verrà rimossa.`}
        onConfirm={() => toDelete && del.mutate(toDelete.id)}
        onCancel={() => setToDelete(null)}
        loading={del.isPending}
      />
      </>}
    </Screen>
  );
}

// stessa scheda per caricare una nuova tabella o modificarne una esistente (file facoltativo in modifica)
function UploadSheet({ visible, editing, initialCode, onClose }: { visible: boolean; editing: Calibration | null; initialCode: string; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [code, setCode] = useState("");
  const [brand, setBrand] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && editing) {
      setCode(editing.pump_code);
      setBrand(editing.brand);
      setTitle(editing.title);
      setNotes(editing.notes ?? "");
    } else if (visible && initialCode) setCode((c) => c || initialCode.toUpperCase());
  }, [visible, editing, initialCode]);

  const close = () => {
    setFile(null);
    setCode("");
    setBrand("");
    setTitle("");
    setNotes("");
    setError(null);
    onClose();
  };

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: TYPES, copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    setFile(a);
    // suggerisce il codice pompa dal nome file (es. "3942F210 taratura.pdf")
    const m = (a.name || "").toUpperCase().match(/[0-9]{3,}[A-Z0-9]*/);
    if (!code && m) setCode(m[0]);
  };

  const submit = async () => {
    if (!file && !editing) return setError("Scegli il file PDF o Word");
    if (!code.trim()) return setError("Inserisci il codice pompa");
    setError(null);
    setBusy(true);
    try {
      const meta = { pump_code: code.trim(), brand: brand.trim(), title: title.trim(), notes: notes.trim() };
      // senza server (o server spento): la tabella resta sul telefono
      const saveHere = async () => {
        const f = file ? await keepTechFile(file.uri, file.name || "taratura.pdf", file.mimeType || "application/pdf", `taratura-${meta.pump_code.replace(/\W/g, "")}`) : null;
        await saveCalLocal(editing?.id ?? null, { ...meta, ...(f ? { local_ref: f.ref, file_name: f.name, mime: f.mime, size: file?.size ?? 0 } : {}) });
      };
      if (!process.env.EXPO_PUBLIC_BACKEND_URL || editing?.local_ref || editing?.id.startsWith("cal_")) await saveHere();
      else {
        let res: Response | null = null;
        try {
          res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/calibrations${editing ? `/${editing.id}` : ""}`, {
            method: editing ? "PUT" : "POST",
            headers: await authHeaders(),
            files: file ? { file: { uri: file.uri, name: file.name || "taratura", mimeType: file.mimeType || undefined } } : {},
            fields: meta,
          });
        } catch {
          res = null; // salvo sul telefono
        }
        if (!res || res.status >= 500 || res.status === 401) await saveHere();
        else if (!res.ok) throw new Error(await readError(res, editing ? "Salvataggio non riuscito" : "Caricamento non riuscito"));
      }
      queryClient.invalidateQueries({ queryKey: ["calibrations"] });
      toast.show(editing ? "Tabella aggiornata" : "Tabella caricata");
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Caricamento non riuscito");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.overlay}>
        <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
          <Text style={styles.panelTitle}>{editing ? "Modifica tabella" : "Carica tabella taratura"}</Text>
          <KeyboardAwareScrollView bottomOffset={16} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.md }}>
            <Button label={file ? file.name : editing ? `Sostituisci file (attuale: ${editing.file_name})` : "Scegli file PDF o Word"} icon="file-upload-outline" variant="secondary" onPress={pick} testID="taratura-pick-file-button" />
            <Input label="Codice pompa *" testID="taratura-input-codice" value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="Es. 3942F210" />
            <Input label="Marca" testID="taratura-input-marca" value={brand} onChangeText={setBrand} placeholder="Es. Bosch VE, Denso, Delphi" />
            <Input label="Descrizione" testID="taratura-input-descrizione" value={title} onChangeText={setTitle} placeholder="Es. Iveco Daily 2.8" />
            <Input label="Note" testID="taratura-input-note" value={notes} onChangeText={setNotes} placeholder="Es. valori a 1000 giri, anticipo statico…" multiline />
            {error ? (
              <Text style={styles.error} testID="taratura-error">
                {error}
              </Text>
            ) : null}
          </KeyboardAwareScrollView>
          <View style={styles.actions}>
            <Button label="Annulla" variant="secondary" onPress={close} testID="taratura-cancel-button" style={{ flex: 1 }} />
            <Button label={editing ? "Salva" : "Carica"} icon={editing ? "content-save" : "upload"} onPress={submit} loading={busy} testID="taratura-save-button" style={{ flex: 2 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  searchWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingRight: spacing.xs },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md },
  code: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, letterSpacing: 0.5 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  panel: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1, padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md, maxHeight: "90%" },
  panelTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
}));
