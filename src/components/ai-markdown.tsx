// Markdown essenziale per le risposte dell'AI: paragrafi, elenchi "- " / "1." e **grassetto**.

import { Linking, Text, View } from "react-native";

import { makeStyles, spacing, fontSizes } from "@/src/theme";

function Inline({ text, style }: { text: string; style: object }) {
  const styles = useStyles();
  const parts = text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)\]]+)/g).filter(Boolean);
  return (
    <Text style={style} selectable>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? (
          <Text key={i} style={styles.bold}>
            {p.slice(2, -2)}
          </Text>
        ) : /^https?:\/\//.test(p) ? (
          <Text key={i} style={styles.link} onPress={() => Linking.openURL(p)}>
            {p.replace(/^https?:\/\/(www\.)?/, "").slice(0, 48)}
          </Text>
        ) : (
          p.replace(/^#+\s*/, "")
        ),
      )}
    </Text>
  );
}

export function AiMarkdown({ text }: { text: string }) {
  const styles = useStyles();
  const lines = text.split("\n");
  return (
    <View style={{ gap: 6 }}>
      {lines.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return null;
        const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
        const num = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
        if (bullet || num) {
          const indent = /^\s{2,}/.test(line) ? spacing.md : 0;
          return (
            <View key={i} style={[styles.li, { paddingLeft: indent }]}>
              <Text style={styles.dot}>{num ? `${num[1]}.` : "•"}</Text>
              <Inline text={(bullet ? bullet[1] : num![2]) ?? ""} style={styles.body} />
            </View>
          );
        }
        const heading = /^#+\s/.test(line);
        return <Inline key={i} text={line} style={heading ? [styles.body, styles.bold] : styles.body} />;
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  body: { color: colors.onSurface, fontSize: fontSizes.base, lineHeight: 22, flexShrink: 1 },
  bold: { fontWeight: "700", color: colors.onSurface },
  link: { color: colors.brandPrimary, textDecorationLine: "underline" },
  li: { flexDirection: "row", gap: spacing.sm },
  dot: { color: colors.brandPrimary, fontSize: fontSizes.base, lineHeight: 22, fontWeight: "700", minWidth: 14 },
}));
