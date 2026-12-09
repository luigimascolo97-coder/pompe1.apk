// Assistente: storico della conversazione, consigli del giorno e interruttori voce / mani libere.

import { Pressable, Switch, Text, View } from "react-native";

import { MaterialCommunityIcons } from "@/src/components/ui";
import { makeStyles, spacing, fontSizes, radius, useTheme } from "@/src/theme";

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export function ChatHistory({ turns, onClear }: { turns: ChatTurn[]; onClear: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (!turns.length) return null;
  return (
    <View style={{ gap: spacing.sm }} testID="assistente-chat">
      <View style={styles.head}>
        <Text style={styles.label}>Conversazione</Text>
        <Pressable onPress={onClear} hitSlop={8} style={styles.clear} accessibilityRole="button" testID="assistente-chat-clear">
          <MaterialCommunityIcons name="broom" size={16} color={colors.muted} />
          <Text style={styles.clearText}>Nuova conversazione</Text>
        </Pressable>
      </View>
      {turns.map((t, i) => (
        <View
          key={i}
          style={[styles.bubble, t.role === "user" ? [styles.user, { backgroundColor: colors.brandPrimary }] : [styles.bot, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]]}
          testID={`assistente-chat-${t.role}-${i}`}
        >
          <Text style={[styles.text, { color: t.role === "user" ? colors.onBrandPrimary : colors.onSurface }]}>{t.text}</Text>
        </View>
      ))}
    </View>
  );
}

export function Briefing({ text, suggestions, onAsk, onSpeak }: { text: string; suggestions: string[]; onAsk: (q: string) => void; onSpeak: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.brief, { backgroundColor: colors.surfaceSecondary, borderColor: colors.brandPrimary }]} testID="assistente-briefing">
      <View style={styles.head}>
        <MaterialCommunityIcons name="weather-sunny" size={20} color={colors.brandPrimary} />
        <Text style={[styles.label, { flex: 1 }]}>Consigli del giorno</Text>
        <Pressable onPress={onSpeak} hitSlop={8} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Leggi ad alta voce" testID="assistente-briefing-speak">
          <MaterialCommunityIcons name="volume-high" size={22} color={colors.brandPrimary} />
        </Pressable>
      </View>
      <Text style={styles.text} testID="assistente-briefing-text">
        {text}
      </Text>
      <View style={styles.chips}>
        {suggestions.map((s, i) => (
          <Pressable key={s} onPress={() => onAsk(s)} style={[styles.chip, { borderColor: colors.border }]} accessibilityRole="button" testID={`assistente-briefing-tip-${i}`}>
            <Text style={styles.chipText}>{s}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function VoiceToggles({ voice, handsFree, onVoice, onHandsFree }: { voice: boolean; handsFree: boolean; onVoice: (v: boolean) => void; onHandsFree: (v: boolean) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.toggles}>
      <Pressable style={styles.toggle} onPress={() => onVoice(!voice)} accessibilityRole="switch" accessibilityState={{ checked: voice }} testID="assistente-voice-row">
        <MaterialCommunityIcons name="account-voice" size={20} color={voice ? colors.brandPrimary : colors.muted} />
        <Text style={styles.toggleText}>Risponde a voce</Text>
        <Switch value={voice} onValueChange={onVoice} testID="assistente-voice-switch" trackColor={{ true: colors.brandPrimary, false: colors.border }} />
      </Pressable>
      <Pressable style={styles.toggle} onPress={() => onHandsFree(!handsFree)} accessibilityRole="switch" accessibilityState={{ checked: handsFree }} testID="assistente-handsfree-row">
        <MaterialCommunityIcons name="hand-back-right-off-outline" size={20} color={handsFree ? colors.brandPrimary : colors.muted} />
        <Text style={styles.toggleText}>Mani libere</Text>
        <Switch value={handsFree} onValueChange={onHandsFree} testID="assistente-handsfree-switch" trackColor={{ true: colors.brandPrimary, false: colors.border }} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm, justifyContent: "space-between" },
  label: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  clear: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: spacing.xs },
  clearText: { color: colors.muted, fontSize: fontSizes.sm },
  bubble: { maxWidth: "88%", borderRadius: radius.lg, paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  user: { alignSelf: "flex-end", borderBottomRightRadius: 4 },
  bot: { alignSelf: "flex-start", borderWidth: 1, borderBottomLeftRadius: 4 },
  text: { color: colors.onSurface, fontSize: fontSizes.base, lineHeight: 22 },
  brief: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md, minHeight: 40, justifyContent: "center" },
  chipText: { color: colors.onSurface, fontSize: fontSizes.sm, fontWeight: "600" },
  toggles: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  toggle: { flex: 1, minWidth: 150, flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingLeft: spacing.sm, minHeight: 48 },
  toggleText: { flex: 1, color: colors.onSurface, fontSize: fontSizes.sm, fontWeight: "600" },
}));
