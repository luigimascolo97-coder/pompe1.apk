// Lettore codici: foto dell'etichetta o del codice a barre -> articoli trovati in magazzino ed equivalenti.

import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { authHeaders, readError } from "@/src/lib/files";
import { eur } from "@/src/lib/format";
import { uploadForm } from "@/src/utils/upload";
import { safeBack } from "@/src/navigation";
import { PhotoSource, type PickedFile } from "@/src/components/photo-source";
import { Badge, Button, Card, Header, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

interface Match {
  id: string;
  name: string;
  code: string;
  quantity: number;
  sale_price: number;
  location: string;
  vehicle_id: string | null;
  warehouse: string;
  matched_code: string;
}
interface Result {
  codes: string[];
  brand: string;
  description: string;
  matches: Match[];
}

export default function LettoreRoute() {
  return (
    <Protected>
      <Lettore />
    </Protected>
  );
}

function Lettore() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);

  const read = async (file: PickedFile) => {
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      const r = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/parts/identify`, { headers: await authHeaders(), files: { file } });
      if (!r.ok) throw new Error(await readError(r, "Codice non letto"));
      setRes(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Codice non letto");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="reader-screen">
      <Header title="Lettore codici" subtitle="Fotografa etichetta o codice a barre" onBack={() => safeBack(router)} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }}>
        <Card style={{ gap: spacing.sm }}>
          <MaterialCommunityIcons name="barcode-scan" size={32} color={colors.brandPrimary} />
          <Text style={styles.name}>Inquadra da vicino l'etichetta del pezzo</Text>
          <Text style={styles.sub}>Leggo il codice stampato e quello del codice a barre, poi ti mostro l'articolo e i suoi equivalenti in giacenza.</Text>
        </Card>
        {busy ? (
          <View style={styles.busy} testID="reader-busy">
            <ActivityIndicator color={colors.brandPrimary} size="large" />
            <Text style={styles.name}>Sto leggendo il codice…</Text>
          </View>
        ) : (
          <PhotoSource onPick={read} reason="Serve la fotocamera per leggere il codice sull'etichetta del ricambio." prefix="reader" />
        )}
        {error ? (
          <Text style={styles.error} testID="reader-error">
            {error}
          </Text>
        ) : null}

        {res ? (
          <>
            <Card style={{ gap: spacing.xs }} testID="reader-codes">
              <Text style={styles.label}>Codici letti</Text>
              <Text style={styles.code}>{res.codes.join(" · ")}</Text>
              {res.brand || res.description ? <Text style={styles.sub}>{[res.brand, res.description].filter(Boolean).join(" · ")}</Text> : null}
            </Card>
            {res.matches.length === 0 ? (
              <Card style={{ gap: spacing.sm }} testID="reader-no-match">
                <Text style={styles.name}>Nessun articolo in magazzino con questi codici</Text>
                <Button
                  label="Crea nuovo articolo"
                  icon="plus"
                  variant="secondary"
                  onPress={() => router.push(`/ricambio/nuova?code=${encodeURIComponent(res.codes[0])}&name=${encodeURIComponent(res.description)}`)}
                  testID="reader-create-button"
                />
              </Card>
            ) : (
              <>
                <Text style={styles.label}>Trovati in magazzino · tocca per vedere gli equivalenti</Text>
                <Card style={{ gap: 0 }}>
                  {res.matches.map((m) => (
                    <Pressable key={m.id} style={styles.row} onPress={() => router.push(`/ricambio/${m.id}`)} testID={`reader-match-${m.id}`}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.name} numberOfLines={2}>
                          {m.name}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          Cod. {m.matched_code} · {m.warehouse}
                          {m.location ? ` · ${m.location}` : ""}
                          {m.sale_price ? ` · ${eur(m.sale_price)}` : ""}
                        </Text>
                      </View>
                      <Badge label={m.quantity > 0 ? `${m.quantity} pz` : "Esaurito"} tone={m.quantity > 0 ? "success" : "neutral"} />
                      <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
                    </Pressable>
                  ))}
                </Card>
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  code: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl },
  busy: { alignItems: "center", gap: spacing.sm, padding: spacing.xl },
  error: { color: colors.error, fontSize: fontSizes.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
}));
