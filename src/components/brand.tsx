// Logo e nome dell'officina mostrati in Home; il titolare li modifica toccando l'intestazione.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { api, getToken } from "@/src/lib/api";
import { authHeaders, readError } from "@/src/lib/files";
import type { Settings } from "@/src/lib/types";
import { uploadForm } from "@/src/utils/upload";
import { Button, Input, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export function useSettings() {
  return useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });
}

export function useLogoUrl(settings: Settings | undefined): string | null {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    getToken().then(setToken);
  }, []);
  if (!settings?.has_logo || !token || !process.env.EXPO_PUBLIC_BACKEND_URL) return null;
  return `${process.env.EXPO_PUBLIC_BACKEND_URL}/api/settings/logo?token=${encodeURIComponent(token)}&v=${settings.logo_version ?? ""}`;
}

export function ShopLogo({ uri, size }: { uri: string | null; size: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.logoBox, { width: size, height: size }]}>
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="contain" transition={150} />
      ) : (
        <MaterialCommunityIcons name="garage" size={size * 0.55} color={colors.brandPrimary} />
      )}
    </View>
  );
}

export function BrandSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const settingsQ = useSettings();
  const logoUrl = useLogoUrl(settingsQ.data);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(settingsQ.data?.name ?? "");
      setError(null);
    }
  }, [visible, settingsQ.data?.name]);

  const refresh = (s: Settings) => {
    queryClient.setQueryData(["settings"], s);
    queryClient.invalidateQueries({ queryKey: ["settings"] });
  };

  const saveName = useMutation({
    mutationFn: () => {
      if (!name.trim()) throw new Error("Inserisci il nome dell'officina: compare su fatture e report");
      return api.put<Settings>("/api/settings", { ...settingsQ.data, name: name.trim() });
    },
    onSuccess: (s) => {
      refresh(s);
      toast.show("Nome officina aggiornato");
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });

  const removeLogo = useMutation({
    mutationFn: () => api.delete<Settings>("/api/settings/logo"),
    onSuccess: (s) => {
      refresh(s);
      toast.show("Logo rimosso");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });

  const pickLogo = async () => {
    setError(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8, allowsEditing: true, aspect: [1, 1] });
      if (r.canceled || !r.assets[0]) return;
      const a = r.assets[0];
      setUploading(true);
      const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/settings/logo`, {
        headers: await authHeaders(),
        files: { file: { uri: a.uri, name: a.fileName || "logo.png", mimeType: a.mimeType || "image/png" } },
      });
      if (!res.ok) throw new Error(await readError(res, "Caricamento non riuscito"));
      refresh((await res.json()) as Settings);
      toast.show("Logo aggiornato");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(/unsupported|type|file/i.test(msg) && !/[àèéìòù]|Carica|Logo/.test(msg) ? "Scegli un'immagine valida (JPG, PNG o HEIC)" : msg || "Scegli un'immagine valida");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
        <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="brand-sheet">
          <Text style={styles.title}>La tua officina</Text>
          <View style={styles.logoRow}>
            <Pressable onPress={pickLogo} disabled={uploading} testID="brand-logo-preview">
              <ShopLogo uri={logoUrl} size={88} />
              {uploading ? (
                <View style={styles.uploading}>
                  <ActivityIndicator color={colors.brandPrimary} />
                </View>
              ) : null}
            </Pressable>
            <View style={{ flex: 1, gap: spacing.sm }}>
              <Button label={settingsQ.data?.has_logo ? "Cambia logo" : "Aggiungi logo"} icon="image-plus" size="sm" onPress={pickLogo} disabled={uploading} testID="brand-pick-logo-button" />
              {settingsQ.data?.has_logo ? (
                <Button label="Rimuovi logo" icon="trash-can-outline" size="sm" variant="secondary" onPress={() => removeLogo.mutate()} loading={removeLogo.isPending} testID="brand-remove-logo-button" />
              ) : null}
            </View>
          </View>
          <Input
            label="Nome officina / società"
            testID="brand-name-input"
            value={name}
            onChangeText={(v) => {
              setName(v);
              setError(null);
            }}
            placeholder="Es. Diesel Service Rossi"
          />
          {error ? (
            <Text style={styles.error} testID="brand-error">
              {error}
            </Text>
          ) : null}
          <Text style={styles.sub}>Il nome compare anche su fatture, promemoria e report.</Text>
          <View style={styles.actions}>
            <Button label="Chiudi" variant="secondary" size="sm" onPress={onClose} testID="brand-cancel-button" style={{ flex: 1 }} />
            <Button label="Salva" icon="content-save" size="sm" onPress={() => saveName.mutate()} loading={saveName.isPending} disabled={!settingsQ.data} testID="brand-save-button" style={{ flex: 1 }} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  logoBox: { borderRadius: radius.md, backgroundColor: colors.surfaceTertiary, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  logoRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  uploading: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", borderRadius: radius.md },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  error: { color: colors.error, fontSize: fontSizes.sm },
  actions: { flexDirection: "row", gap: spacing.md },
}));
