// Sezione delle Impostazioni: riga compatta che si apre al tocco.

import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

export function SettingsSection({ title, sub, icon, children, testID, defaultOpen = false }: { title: string; sub?: string; icon: Icon; children: ReactNode; testID: string; defaultOpen?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={styles.box} testID={testID}>
      <Pressable onPress={() => setOpen((v) => !v)} style={styles.head} testID={`${testID}-toggle`} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={[styles.icon, { backgroundColor: colors.brandTertiary }]}>
          <MaterialCommunityIcons name={icon} size={22} color={colors.onBrandTertiary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          {sub ? (
            <Text style={styles.sub} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        <MaterialCommunityIcons name={open ? "chevron-up" : "chevron-down"} size={26} color={colors.muted} />
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { backgroundColor: c.surfaceSecondary, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.displayBold, fontSize: 20, color: c.onSurface },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md },
}));
