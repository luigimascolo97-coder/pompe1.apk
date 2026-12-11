// Anagrafiche: accesso rapido unificato a Clienti, Fornitori e Mezzi/Veicoli (dati del telefono).
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { safeBack } from "@/src/navigation";
import { Button, Card, Header, MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

export default function AnagraficheRoute() {
  return (
    <Protected>
      <Anagrafiche />
    </Protected>
  );
}

function Anagrafiche() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const count = (key: string, path: string) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useQuery({ queryKey: [key], queryFn: () => api.get<unknown[]>(path) }).data?.length;
  const rows = [
    { id: "clienti", icon: "account-multiple-outline", title: "Clienti", sub: "Privati e Partite IVA", n: count("customers", "/api/customers"), to: "/clienti", add: "/cliente/nuova", addLabel: "Nuovo cliente" },
    { id: "fornitori", icon: "truck-delivery-outline", title: "Fornitori", sub: "Ricambisti, utenze, consulenze e listini", n: count("suppliers", "/api/suppliers"), to: "/fornitori", add: null, addLabel: "" },
    { id: "mezzi", icon: "van-utility", title: "Mezzi e veicoli", sub: "Furgoni aziendali e auto personali, con scadenze", n: count("vehicles", "/api/vehicles"), to: "/flotta", add: null, addLabel: "" },
    { id: "trattori", icon: "tractor-variant", title: "Mezzi agricoli dei clienti", sub: "Trattori e motori ricordati negli interventi", n: undefined, to: "/mezzi-agricoli", add: null, addLabel: "" },
  ];
  return (
    <View style={styles.screen} testID="anagrafiche-screen">
      <Header title="Anagrafiche" subtitle="Clienti, fornitori e mezzi" onBack={() => safeBack(router)} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: insets.bottom + 40 }}>
        {rows.map((r) => (
          <Card key={r.id} onPress={() => router.push(r.to as never)} testID={`anagrafiche-${r.id}`} style={{ gap: spacing.sm }}>
            <View style={styles.row}>
              <MaterialCommunityIcons name={r.icon as never} size={30} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{r.title}</Text>
                <Text style={styles.sub}>{r.sub}</Text>
              </View>
              {r.n !== undefined ? <Text style={styles.count} testID={`anagrafiche-${r.id}-count`}>{r.n}</Text> : null}
              <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
            </View>
            {r.add ? <Button label={r.addLabel} icon="plus" size="sm" variant="secondary" onPress={() => router.push(r.add as never)} testID={`anagrafiche-${r.id}-add`} /> : null}
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: c.onSurface, fontSize: fontSizes.lg, fontWeight: "700" },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  count: { fontFamily: fonts.displayBold, fontSize: 24, color: c.onSurface },
}));
