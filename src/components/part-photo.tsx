// Foto del ricambio: icona ben visibile; tocco = foto ingrandita (o scatta/scegli se manca).

import { useEffect, useState } from "react";
import { Image, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, IconButton, MaterialCommunityIcons } from "@/src/components/ui";
import { PhotoSource, type PickedFile } from "@/src/components/photo-source";
import { adoptLegacyPhoto, keepPhoto, partKey, partPhotoUri, photoUri, setPartPhoto, usePartPhotos } from "@/src/local/photos";
import type { Part } from "@/src/lib/types";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

export function PhotoViewer({ uri, title, onClose, children }: { uri: string | null; title?: string; onClose: () => void; children?: React.ReactNode }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.viewer, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md }]} testID="photo-viewer">
        <View style={styles.viewerHead}>
          <Text style={styles.viewerTitle} numberOfLines={1}>
            {title ?? ""}
          </Text>
          <Pressable onPress={onClose} style={styles.close} testID="photo-viewer-close" accessibilityLabel="Chiudi">
            <MaterialCommunityIcons name="close" size={30} color="#FFFFFF" />
          </Pressable>
        </View>
        {uri ? <Image source={{ uri }} style={styles.big} resizeMode="contain" testID="photo-viewer-image" /> : null}
        {children}
      </View>
    </Modal>
  );
}

export function PartPhotoButton({ part, size = "md", variant = "thumb" }: { part: Pick<Part, "id" | "code" | "name" | "alt_codes">; size?: "md" | "lg"; variant?: "thumb" | "pill" }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const toast = useToast();
  const photos = usePartPhotos();
  const uri = partPhotoUri(photos, part);
  const own = !!uri && (photoUri(photos[partKey(part)]) === uri || photoUri(photos[`i:${part.id}`]) === uri);
  const legacy = !!photos[`i:${part.id}`];
  useEffect(() => {
    if (legacy) void adoptLegacyPhoto(part);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legacy, part.id]);
  const [view, setView] = useState(false);
  const [pick, setPick] = useState(false);

  const onPick = async (f: PickedFile) => {
    try {
      await setPartPhoto(part, await keepPhoto(f.uri, `part-${part.code || part.id}`));
      setPick(false);
      toast.show("Foto del prodotto salvata");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Foto non salvata", "error");
    }
  };

  const dim = size === "lg" ? 56 : 44;
  return (
    <>
      {variant === "pill" ? (
        <Pressable
          onPress={() => (uri ? setView(true) : setPick(true))}
          style={[styles.pill, { borderColor: uri ? colors.brandPrimary : colors.border }]}
          testID={`part-photo-pill-${part.id}`}
          accessibilityLabel={uri ? "Vedi foto del ricambio" : "Aggiungi foto del ricambio"}
          hitSlop={6}
        >
          <MaterialCommunityIcons name={uri ? "image-search-outline" : "camera-plus-outline"} size={20} color={uri ? colors.brandPrimary : colors.muted} />
          <Text style={[styles.pillText, { color: uri ? colors.brandPrimary : colors.muted }]}>{uri ? "Vedi foto" : "Aggiungi foto"}</Text>
        </Pressable>
      ) : (
      <Pressable
        onPress={() => (uri ? setView(true) : setPick(true))}
        style={[styles.thumbBtn, { width: dim, height: dim, borderColor: uri ? colors.brandPrimary : colors.border }]}
        testID={`part-photo-${part.id}`}
        accessibilityLabel={uri ? "Vedi foto del ricambio" : "Aggiungi foto del ricambio"}
      >
        {uri ? <Image source={{ uri }} style={styles.thumb} /> : <MaterialCommunityIcons name="camera-plus-outline" size={24} color={colors.muted} />}
      </Pressable>
      )}
      <PhotoViewer uri={view ? uri : null} title={part.name} onClose={() => setView(false)}>
        <Text style={styles.shared}>
          {own ? "Foto unica del prodotto: la vedi in Magazzino, sul furgone e negli interventi." : "Foto del prodotto equivalente (codice alternativo). \"Cambia foto\" ne salva una propria per questo articolo."}
        </Text>
        <View style={styles.viewerActions}>
          <Button label="Cambia foto" icon="camera" variant="secondary" onPress={() => { setView(false); setPick(true); }} style={{ flex: 1 }} testID="part-photo-change" />
          {own ? <Button label="Rimuovi" icon="delete-outline" variant="danger" onPress={async () => { await setPartPhoto(part, null); setView(false); }} style={{ flex: 1 }} testID="part-photo-remove" /> : null}
        </View>
      </PhotoViewer>
      <Modal visible={pick} transparent animationType="slide" onRequestClose={() => setPick(false)}>
        <Pressable style={styles.overlay} onPress={() => setPick(false)} />
        <View style={styles.sheet} testID="part-photo-sheet">
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              Foto: {part.name}
            </Text>
            <IconButton icon="close" onPress={() => setPick(false)} testID="part-photo-sheet-close" />
          </View>
          <PhotoSource onPick={onPick} reason="Fotografa il ricambio per riconoscerlo al volo" prefix="part-photo" />
        </View>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  thumbBtn: { borderRadius: radius.md, borderWidth: 2, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceTertiary },
  thumb: { width: "100%", height: "100%" },
  pill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1.5, backgroundColor: c.surfaceTertiary },
  shared: { color: "#FFFFFF", opacity: 0.8, fontSize: fontSizes.sm, textAlign: "center" },
  pillText: { fontSize: fontSizes.sm, fontWeight: "700" },
  viewer: { flex: 1, backgroundColor: "#000000", paddingHorizontal: spacing.md, gap: spacing.md },
  viewerHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  viewerTitle: { flex: 1, color: "#FFFFFF", fontFamily: fonts.displayBold, fontSize: 22 },
  close: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  big: { flex: 1, width: "100%" },
  viewerActions: { flexDirection: "row", gap: spacing.md },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { backgroundColor: c.surfaceSecondary, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { flex: 1, fontFamily: fonts.displayBold, fontSize: fontSizes.lg, color: c.onSurface },
}));
