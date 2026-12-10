// Tipo di cliente: Partita IVA (azienda agricola / ditta) o Privato.

import { Pressable, Text, View } from "react-native";

import { Badge } from "@/src/components/ui";
import type { Customer } from "@/src/lib/types";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

export type CustomerKind = "privato" | "piva";

export function KindBadge({ kind, testID }: { kind?: string; testID?: string }) {
  return <Badge label={kind === "piva" ? "P.IVA" : "Privato"} tone={kind === "piva" ? "info" : "neutral"} testID={testID} />;
}

export function KindPicker({ value, onChange, testID }: { value: CustomerKind; onChange: (k: CustomerKind) => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.seg} testID={testID}>
      {(["piva", "privato"] as const).map((k) => (
        <Pressable key={k} onPress={() => onChange(k)} style={[styles.item, value === k && { backgroundColor: colors.brandPrimary }]} testID={`${testID}-${k}`}>
          <Text style={[styles.text, { color: value === k ? colors.onBrandPrimary : colors.onSurfaceSecondary }]}>{k === "piva" ? "Partita IVA" : "Privato"}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// riga fiscale per i riepiloghi
export const fiscalLine = (c: Pick<Customer, "kind" | "piva" | "cf" | "sdi" | "pec">) =>
  c.kind === "piva" ? [c.piva && `P.IVA ${c.piva}`, c.sdi && `SDI ${c.sdi}`, c.pec && `PEC ${c.pec}`].filter(Boolean).join(" · ") : c.cf ? `C.F. ${c.cf}` : "";

const useStyles = makeStyles((c) => ({
  seg: { flexDirection: "row", backgroundColor: c.surfaceTertiary, borderRadius: radius.pill, padding: 4, gap: 4 },
  item: { flex: 1, minHeight: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.sm },
  text: { fontSize: fontSizes.base, fontWeight: "700" },
}));
