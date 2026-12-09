// Foto del banco prova allegate al lavoro (accanto alla tabella di taratura).

import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, getToken } from "@/src/lib/api";
import { authHeaders, readError } from "@/src/lib/files";
import type { Job } from "@/src/lib/types";
import { uploadForm } from "@/src/utils/upload";
import { Button, ConfirmDialog, IconButton, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

type CameraGate = "explain" | "blocked" | null;

export function JobBenchPhotos({ job }: { job: Job }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [gate, setGate] = useState<CameraGate>(null);
  const photos = job.bench_photos ?? [];

  useEffect(() => {
    getToken().then(setToken);
  }, []);
  const url = (pid: string) => `${process.env.EXPO_PUBLIC_BACKEND_URL}/api/jobs/${job.id}/photos/${pid}?token=${encodeURIComponent(token ?? "")}`;

  const upload = async (asset: ImagePicker.ImagePickerAsset) => {
    setBusy(true);
    try {
      const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/jobs/${job.id}/photos`, {
        headers: await authHeaders(),
        files: { file: { uri: asset.uri, name: asset.fileName || "banco.jpg", mimeType: asset.mimeType || "image/jpeg" } },
      });
      if (!res.ok) throw new Error(await readError(res, "Caricamento non riuscito"));
      queryClient.invalidateQueries({ queryKey: ["job", job.id] });
      toast.show("Foto del banco salvata");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Caricamento non riuscito", "error");
    } finally {
      setBusy(false);
    }
  };

  const fromLibrary = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
      if (!r.canceled && r.assets[0]) await upload(r.assets[0]);
    } catch {
      toast.show("Scegli una foto valida (JPG, PNG o HEIC)", "error");
    }
  };

  const openCamera = async () => {
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.7 });
    if (!r.canceled && r.assets[0]) await upload(r.assets[0]);
  };

  // permesso fotocamera: controllo, spiegazione prima della richiesta, impostazioni se bloccato
  const takePhoto = async () => {
    const perm = await ImagePicker.getCameraPermissionsAsync();
    if (perm.granted) return openCamera();
    setGate(perm.canAskAgain ? "explain" : "blocked");
  };
  const askCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.granted) {
      setGate(null);
      return openCamera();
    }
    setGate(perm.canAskAgain ? "explain" : "blocked");
  };

  const remove = useMutation({
    mutationFn: (pid: string) => api.delete<Job>(`/api/jobs/${job.id}/photos/${pid}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["job", job.id] });
      setToDelete(null);
      setViewing(null);
      toast.show("Foto eliminata");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const current = photos.find((p) => p.id === viewing);

  return (
    <View style={styles.section} testID="job-bench-section">
      <Text style={styles.label}>Foto banco prova</Text>
      {photos.length ? (
        <View style={styles.grid}>
          {photos.map((p) => (
            <Pressable key={p.id} onPress={() => setViewing(p.id)} style={styles.thumbWrap} testID={`job-bench-photo-${p.id}`}>
              {token ? <Image source={{ uri: url(p.id) }} style={styles.thumb} contentFit="cover" transition={150} /> : null}
            </Pressable>
          ))}
        </View>
      ) : (
        <Text style={styles.sub}>Fotografa il risultato del banco e tienilo vicino alla tabella di taratura.</Text>
      )}
      <View style={styles.actions}>
        <Button label="Scatta foto" icon="camera" size="sm" onPress={takePhoto} disabled={busy} testID="job-bench-camera-button" style={{ flex: 1 }} />
        <Button label="Galleria" icon="image-multiple" size="sm" variant="secondary" onPress={fromLibrary} disabled={busy} testID="job-bench-library-button" style={{ flex: 1 }} />
      </View>
      {busy ? (
        <View style={styles.busy} testID="job-bench-uploading">
          <ActivityIndicator color={colors.brandPrimary} />
          <Text style={styles.sub}>Caricamento foto…</Text>
        </View>
      ) : null}

      <Modal visible={!!current} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={[styles.viewer, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }]} testID="job-bench-viewer">
          <View style={styles.viewerBar}>
            <IconButton icon="close" onPress={() => setViewing(null)} testID="job-bench-viewer-close" />
            <Text style={styles.viewerMeta} numberOfLines={1}>
              {current ? new Date(/[zZ]$/.test(current.created_at) ? current.created_at : `${current.created_at}Z`).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""}
              {current?.user_name ? ` · ${current.user_name}` : ""}
            </Text>
            <IconButton icon="trash-can-outline" tone="danger" onPress={() => current && setToDelete(current.id)} testID="job-bench-delete-button" />
          </View>
          {current && token ? <Image source={{ uri: url(current.id) }} style={{ flex: 1 }} contentFit="contain" /> : null}
        </View>
        <ConfirmDialog
          visible={!!toDelete}
          title="Eliminare la foto?"
          message="La foto del banco verrà tolta dal lavoro."
          confirmLabel="Elimina"
          onConfirm={() => toDelete && remove.mutate(toDelete)}
          onCancel={() => setToDelete(null)}
          loading={remove.isPending}
        />
      </Modal>

      <Modal visible={!!gate} transparent animationType="fade" onRequestClose={() => setGate(null)}>
        <View style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="job-bench-permission">
            <MaterialCommunityIcons name="camera-outline" size={36} color={colors.brandPrimary} />
            <Text style={styles.panelTitle}>Fotocamera</Text>
            <Text style={styles.sub}>
              {gate === "blocked"
                ? "L'accesso alla fotocamera è disattivato. Attivalo nelle impostazioni per fotografare il banco, oppure scegli una foto dalla galleria."
                : "Serve la fotocamera per fotografare i risultati del banco prova e allegarli al lavoro."}
            </Text>
            <View style={styles.actions}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setGate(null)} testID="job-bench-permission-cancel" style={{ flex: 1 }} />
              {gate === "blocked" ? (
                <Button
                  label="Apri impostazioni"
                  size="sm"
                  onPress={() => {
                    setGate(null);
                    Linking.openSettings();
                  }}
                  testID="job-bench-open-settings"
                  style={{ flex: 1 }}
                />
              ) : (
                <Button label="Consenti" size="sm" onPress={askCamera} testID="job-bench-permission-allow" style={{ flex: 1 }} />
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  section: { gap: spacing.sm },
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  thumbWrap: { width: 96, height: 96, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.surfaceTertiary, borderWidth: 1, borderColor: colors.border },
  thumb: { width: "100%", height: "100%" },
  actions: { flexDirection: "row", gap: spacing.sm },
  busy: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)" },
  viewerBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, gap: spacing.sm },
  viewerMeta: { flex: 1, color: colors.onSurface, fontSize: fontSizes.sm, textAlign: "center" },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md, alignItems: "center" },
  panelTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
}));
