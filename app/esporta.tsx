// Esportazioni: Excel (CSV con ; per Excel italiano) e PDF di lavori, magazzino, fatture, clienti, movimenti, economia.

import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { shareAuthedFile } from "@/src/lib/share-file";
import { shareUsagePdf } from "@/src/lib/usage-pdf";
import { safeBack } from "@/src/navigation";
import { Button, Card, Header, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fontSizes, useTheme } from "@/src/theme";

const ITEMS = [
  { key: "lavori", label: "Lavori", icon: "wrench" },
  { key: "magazzino", label: "Magazzino", icon: "package-variant" },
  { key: "fatture", label: "Fatture", icon: "receipt" },
  { key: "clienti", label: "Clienti", icon: "account-multiple" },
  { key: "movimenti", label: "Movimenti magazzino", icon: "swap-horizontal" },
  { key: "economia", label: "Report economico", icon: "chart-areaspline" },
];

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

export default function EsportaRoute() {
  return (
    <Protected>
      <Esporta />
    </Protected>
  );
}

function Esporta() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, label: string, kind: "csv" | "pdf") => {
    setBusy(`${key}-${kind}`);
    try {
      const day = new Date().toISOString().slice(0, 10);
      if (kind === "csv") {
        const r = await shareAuthedFile(`/api/export/${key}`, `${key}-${day}.csv`, "text/csv", "share", `${label} (Excel)`);
        if (r === "downloaded") toast.show("File Excel scaricato");
      } else {
        const d = await api.get<{ columns: string[]; rows: unknown[][] }>(`/api/export/${key}?format=json`);
        const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(label)}</title><style>
          body{font-family:Helvetica,Arial,sans-serif;font-size:10px;padding:20px;color:#111} h1{font-size:18px;margin:0 0 4px}
          table{width:100%;border-collapse:collapse} th{text-align:left;border-bottom:1px solid #111;padding:4px;font-size:9px;text-transform:uppercase}
          td{padding:3px 4px;border-bottom:1px solid #eee}</style></head><body>
          <h1>${esc(label)}</h1><p>${d.rows.length} righe · ${new Date().toLocaleDateString("it-IT")}</p>
          <table><thead><tr>${d.columns.map((c) => `<th>${esc(c.replace(/_/g, " "))}</th>`).join("")}</tr></thead>
          <tbody>${d.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(typeof v === "number" ? v.toLocaleString("it-IT") : v)}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`;
        await shareUsagePdf(html, `${label} ${day}`);
      }
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Esportazione non riuscita", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen testID="esporta-screen">
      <Header title="Esporta dati" subtitle="Excel per il commercialista, PDF da stampare o inviare" onBack={() => safeBack(router)} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 40 }}>
        {ITEMS.map((it) => (
          <Card key={it.key} style={{ gap: spacing.sm }} testID={`export-${it.key}`}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <MaterialCommunityIcons name={it.icon as never} size={22} color={colors.brandPrimary} />
              <Text style={styles.name}>{it.label}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <Button label="Excel" icon="microsoft-excel" variant="secondary" size="sm" onPress={() => run(it.key, it.label, "csv")} loading={busy === `${it.key}-csv`} testID={`export-${it.key}-csv`} style={{ flex: 1 }} />
              <Button label="PDF" icon="file-pdf-box" variant="secondary" size="sm" onPress={() => run(it.key, it.label, "pdf")} loading={busy === `${it.key}-pdf`} testID={`export-${it.key}-pdf`} style={{ flex: 1 }} />
            </View>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
}));
