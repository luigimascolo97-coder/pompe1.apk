// Anteprima dell'unione: per ogni archivio quante voci verranno aggiunte o aggiornate (niente viene cancellato).
import { Text, View } from "react-native";

import type { MergePreview } from "@/src/local/backup";
import { makeStyles, spacing, fontSizes, radius } from "@/src/theme";

export function MergePreviewBox({ preview }: { preview: MergePreview }) {
  const styles = useStyles();
  return (
    <View style={styles.box} testID="merge-preview">
      <Text style={styles.head}>
        {preview.added} da aggiungere · {preview.updated} da aggiornare{preview.photos ? ` · ${preview.photos} foto` : ""}{preview.docs ? ` · ${preview.docs} PDF/documenti` : ""}
      </Text>
      {preview.rows.map((r) => (
        <View key={r.key} style={styles.row}>
          <Text style={styles.label}>{r.label}</Text>
          <Text style={styles.val}>
            +{r.added} · ↻{r.updated} · ={r.same}
          </Text>
        </View>
      ))}
      {preview.vehicles?.length ? (
        <Text style={styles.note} testID="merge-preview-vehicles">
          Mezzi nei lavori da riallineare: {preview.vehicles.slice(0, 6).join(", ")}{preview.vehicles.length > 6 ? ` e altri ${preview.vehicles.length - 6}` : ""}. Dopo l&apos;unione li trovi in Controllo archivio › &quot;Riallinea mezzo&quot;.
        </Text>
      ) : null}
      <Text style={styles.note}>+ nuovi · ↻ più recenti nel file · = già uguali o più recenti qui. Niente viene cancellato da questo dispositivo.</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { gap: 4, padding: spacing.md, borderRadius: radius.md, backgroundColor: c.surfaceTertiary },
  head: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700", marginBottom: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
  label: { color: c.onSurfaceTertiary, fontSize: fontSizes.sm },
  val: { color: c.onSurfaceTertiary, fontSize: fontSizes.sm, fontWeight: "700", fontVariant: ["tabular-nums"] },
  note: { color: c.muted, fontSize: fontSizes.sm, marginTop: 4 },
}));
