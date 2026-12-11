// Scelta foto/PDF con gestione del permesso fotocamera (spiegazione, nuovo tentativo, impostazioni).

import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Linking, Modal, Text, View } from "react-native";

import { Button, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

export interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
}

export function PhotoSource({ onPick, reason, pdf, prefix }: { onPick: (f: PickedFile) => void; reason: string; pdf?: boolean; prefix: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [gate, setGate] = useState<"explain" | "blocked" | null>(null);

  const fromAsset = (a: ImagePicker.ImagePickerAsset) => onPick({ uri: a.uri, name: a.fileName || "foto.jpg", mimeType: a.mimeType || "image/jpeg" });
  const openCamera = async () => {
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.5 });
    if (!r.canceled && r.assets[0]) fromAsset(r.assets[0]);
  };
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
  const fromLibrary = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.5 });
    if (!r.canceled && r.assets[0]) fromAsset(r.assets[0]);
  };
  const fromPdf = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: false });
    if (!r.canceled && r.assets[0]) onPick({ uri: r.assets[0].uri, name: r.assets[0].name || "listino.pdf", mimeType: "application/pdf" });
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <Button label="Scatta foto" icon="camera" onPress={takePhoto} testID={`${prefix}-camera-button`} />
      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        <Button label="Galleria" icon="image-multiple" variant="secondary" size="sm" onPress={fromLibrary} testID={`${prefix}-library-button`} style={{ flex: 1 }} />
        {pdf ? <Button label="PDF" icon="file-pdf-box" variant="secondary" size="sm" onPress={fromPdf} testID={`${prefix}-pdf-button`} style={{ flex: 1 }} /> : null}
      </View>
      <Modal visible={!!gate} transparent animationType="fade" onRequestClose={() => setGate(null)}>
        <View style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID={`${prefix}-permission`}>
            <MaterialCommunityIcons name="camera-outline" size={36} color={colors.brandPrimary} />
            <Text style={styles.title}>Fotocamera</Text>
            <Text style={styles.sub}>
              {gate === "blocked" ? "L'accesso alla fotocamera è disattivato. Attivalo nelle impostazioni, oppure scegli una foto dalla galleria." : reason}
            </Text>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setGate(null)} testID={`${prefix}-permission-cancel`} style={{ flex: 1 }} />
              {gate === "blocked" ? (
                <Button
                  label="Apri impostazioni"
                  size="sm"
                  onPress={() => {
                    setGate(null);
                    Linking.openSettings();
                  }}
                  testID={`${prefix}-open-settings`}
                  style={{ flex: 1 }}
                />
              ) : (
                <Button label="Consenti" size="sm" onPress={askCamera} testID={`${prefix}-permission-allow`} style={{ flex: 1 }} />
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 420, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md, alignItems: "center" },
  title: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm, textAlign: "center" },
}));
