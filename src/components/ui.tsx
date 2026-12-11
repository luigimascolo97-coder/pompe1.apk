// UI kit condiviso: componenti nativi temizzati (dark officina).

import MaterialCommunityIcons from "@react-native-vector-icons/material-design-icons";
import { Pressable, ScrollView, Text, TextInput, View, Modal, ActivityIndicator, Switch, type TextInputProps, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useState, type ReactNode } from "react";
import DateTimePicker from "@react-native-community/datetimepicker";

import { makeStyles, radius, spacing, fonts, fontSizes, useLook, useTheme, type ThemeColors } from "@/src/theme";
import { feedback } from "@/src/lib/feedback";
import { fmtDate, isValidDateStr } from "@/src/lib/format";

export { MaterialCommunityIcons };

export type Tone = "success" | "warning" | "error" | "info" | "brand" | "neutral";

// ---------------------------------------------------------------------------
// Screen / Header
// ---------------------------------------------------------------------------

export function Screen({ children, testID }: { children: ReactNode; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View testID={testID} style={[styles.screen, { backgroundColor: colors.surface }]}>
      {children}
    </View>
  );
}

export function Header({
  title,
  subtitle,
  onBack,
  right,
  leading,
  onTitlePress,
  onMenu,
  testID,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: ReactNode;
  leading?: ReactNode;
  onTitlePress?: () => void;
  onMenu?: () => void; // tasto ☰ del menu laterale
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]} testID={testID}>
      <View style={styles.headerRow}>
        {onBack ? <IconButton icon="arrow-left" onPress={onBack} testID="header-back-button" /> : null}
        {onMenu ? <IconButton icon="menu" onPress={onMenu} testID="header-menu-button" /> : null}
        <Pressable style={styles.headerTitles} onPress={onTitlePress} disabled={!onTitlePress} testID={onTitlePress ? "header-title-button" : undefined}>
          {leading ?? null}
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>
              {title}
            </Text>
            {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
          </View>
        </Pressable>
        {right ?? null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  loading,
  disabled,
  icon,
  testID,
  style,
  full,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "sm";
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  testID?: string;
  style?: ViewStyle;
  full?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const look = useLook();
  const bg =
    variant === "primary" ? colors.brandPrimary : variant === "secondary" ? colors.surfaceTertiary : variant === "danger" ? colors.error : "transparent";
  const fg =
    variant === "primary" ? colors.onBrandPrimary : variant === "secondary" ? colors.onSurfaceTertiary : variant === "danger" ? colors.onError : colors.brandPrimary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        size === "sm" ? styles.buttonSm : styles.buttonMd,
        { backgroundColor: bg },
        variant === "ghost" && { borderWidth: 1, borderColor: colors.border },
        { borderRadius: look.weight === "leggero" ? radius.sm : look.weight === "ricco" ? radius.lg : radius.md },
        variant === "primary" && look.weight === "ricco" ? look.shadow : null,
        (disabled || loading) && { opacity: 0.5 },
        pressed && look.pressed,
        full && { alignSelf: "stretch" },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <MaterialCommunityIcons name={icon as any} size={size === "sm" ? 16 : 18} color={fg} /> : null}
      {/* l'etichetta resta visibile anche durante il caricamento (es. "Leggo fattura.pdf…") */}
      <Text style={[styles.buttonLabel, { color: fg }, size === "sm" && { fontSize: fontSizes.sm }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, testID, tone = "neutral" }: { icon: string; onPress: () => void; testID?: string; tone?: Tone | "danger" }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const color = tone === "brand" ? colors.brandPrimary : tone === "danger" ? colors.error : colors.onSurfaceSecondary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.6 }]}
    >
      <MaterialCommunityIcons name={icon as any} size={22} color={color} />
    </Pressable>
  );
}

export function FAB({ label, icon = "plus", onPress, bottom, testID }: { label: string; icon?: string; onPress: () => void; bottom: number; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.fab, { bottom, backgroundColor: colors.brandPrimary }, pressed && { opacity: 0.85 }]}
    >
      <MaterialCommunityIcons name={icon as any} size={20} color={colors.onBrandPrimary} />
      <Text style={[styles.fabLabel, { color: colors.onBrandPrimary }]}>{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Chips / Badges / Card
// ---------------------------------------------------------------------------

export function Chip({ label, selected, onPress, testID }: { label: string; selected: boolean; onPress: () => void; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      aria-selected={selected}
      onPress={() => {
        feedback("select");
        onPress();
      }}
      style={({ pressed }) => [
        styles.chip,
        { flexShrink: 0 },
        { backgroundColor: selected ? colors.brandPrimary : colors.surfaceTertiary, borderColor: selected ? colors.brandPrimary : colors.border },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Text style={[styles.chipLabel, { color: selected ? colors.onBrandPrimary : colors.onSurfaceTertiary }]}>{label}</Text>
    </Pressable>
  );
}

// Riga di chip orizzontale: è chrome, mai a doppia riga. Altezza riga 56, chip 36.
export function ChipRow({ children, testID }: { children: ReactNode; testID?: string }) {
  const styles = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow} contentContainerStyle={styles.chipRowContent} testID={testID}>
      {children}
    </ScrollView>
  );
}

export function Badge({ label, tone = "neutral", testID }: { label: string; tone?: Tone; testID?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const pairs: Record<Tone, [string, string]> = {
    success: [colors.success, colors.onSuccess],
    warning: [colors.warning, colors.onWarning],
    error: [colors.error, colors.onError],
    info: [colors.info, colors.onInfo],
    brand: [colors.brandTertiary, colors.onBrandTertiary],
    neutral: [colors.surfaceTertiary, colors.onSurfaceTertiary],
  };
  const [bg, fg] = pairs[tone];
  return (
    <View testID={testID} style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeLabel, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Card({ children, onPress, testID, style }: { children: ReactNode; onPress?: () => void; testID?: string; style?: ViewStyle }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const look = useLook();
  const base = [styles.card, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, borderRadius: look.cardRadius }, look.shadow];
  if (onPress) {
    return (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [...base, pressed && look.pressed, style]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View testID={testID} style={[...base, style]}>
      {children}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export function Input({
  label,
  error,
  hint,
  multiline,
  style,
  right,
  ...props
}: { label?: string; error?: string | null; hint?: string | null; multiline?: boolean; style?: ViewStyle; right?: ReactNode } & TextInputProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={style}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={{ justifyContent: "center" }}>
        <TextInput
          placeholderTextColor={colors.muted}
          multiline={multiline}
          style={[
            styles.input,
            { backgroundColor: colors.surfaceTertiary, color: colors.onSurface, borderColor: colors.border },
            multiline && styles.inputMultiline,
            !!error && { borderColor: colors.error },
            !!right && { paddingRight: 52 },
          ]}
          {...props}
        />
        {right ? <View style={{ position: "absolute", right: 4, top: 0, bottom: 0, justifyContent: "center" }}>{right}</View> : null}
      </View>
      {error ? <Text style={[styles.helper, { color: colors.error }]}>{error}</Text> : hint ? <Text style={[styles.helper, { color: colors.muted }]}>{hint}</Text> : null}
    </View>
  );
}

// Campo data: DatePicker nativo su iOS/Android, input testuale AAAA-MM-GG su web.
export function DateField({ label, value, onChange, testID }: { label: string; value: string | null; onChange: (v: string | null) => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const isWeb = typeof document !== "undefined";
  const valid = value ? isValidDateStr(value) : true;

  return (
    <View style={styles.dateField}>
      <Text style={styles.label}>{label}</Text>
      {isWeb ? (
        <Input
          testID={`${testID}-input`}
          value={value ?? ""}
          onChangeText={(t) => onChange(t || null)}
          placeholder="AAAA-MM-GG"
          keyboardType="numbers-and-punctuation"
        />
      ) : (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          onPress={() => setOpen(true)}
          style={[styles.input, { backgroundColor: colors.surfaceTertiary, borderColor: colors.border, flexDirection: "row", alignItems: "center", gap: 8 }]}
        >
          <Text style={[styles.inputText, { color: value && valid ? colors.onSurface : colors.muted }]}>{value && valid ? fmtDate(value) : "Non impostata"}</Text>
          <MaterialCommunityIcons name="calendar-month-outline" size={18} color={colors.muted} />
        </Pressable>
      )}
      {!valid ? <Text style={[styles.helper, { color: colors.error }]}>Formato data non valido (AAAA-MM-GG)</Text> : null}
      {!isWeb && open ? (
        <DateTimePicker
          value={value && valid ? new Date(`${value}T00:00:00`) : new Date()}
          mode="date"
          display="default"
          onChange={(_e, d) => {
            setOpen(false);
            if (d) {
              const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
              onChange(iso);
            }
          }}
        />
      ) : null}
    </View>
  );
}

// Bottom sheet di selezione (RN Modal): opzioni [{value, label}].
export function SelectSheet({
  visible,
  title,
  options,
  value,
  onSelect,
  onClose,
  testID,
  searchable,
  searchPlaceholder = "Cerca…",
}: {
  visible: boolean;
  title: string;
  options: Array<{ value: string; label: string; sub?: string; search?: string }>;
  value: string | null;
  onSelect: (v: string) => void;
  onClose: () => void;
  testID: string;
  searchable?: boolean;
  searchPlaceholder?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // ogni parola deve comparire nel nome, nel codice o nel sottotitolo (es. "filtro 1457")
  const shown = words.length ? options.filter((o) => {
    const hay = `${o.label} ${o.sub ?? ""} ${o.search ?? ""}`.toLowerCase();
    // i codici si trovano anche scritti con trattini, punti o barre (0445-937-037)
    return words.every((w) => hay.includes(w) || hay.includes(w.replace(/[.\-/]/g, "")));
  }) : options;
  const close = () => {
    setQuery("");
    onClose();
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={[styles.sheetOverlay, { backgroundColor: "rgba(0,0,0,0.6)" }]}>
        <Pressable style={styles.sheetBackdropPress} onPress={close} accessibilityLabel="Chiudi" />
        <View style={[styles.sheetPanel, { backgroundColor: colors.surfaceSecondary, paddingBottom: insets.bottom + 16, borderColor: colors.border }]} testID={testID}>
          <Text style={styles.sheetTitle}>{title}</Text>
          {searchable ? (
            <View style={{ marginBottom: spacing.sm }}>
              <Input
                testID={`${testID}-search`}
                value={query}
                onChangeText={setQuery}
                placeholder={searchPlaceholder}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                right={
                  query ? (
                    <Pressable onPress={() => setQuery("")} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel="Cancella ricerca" testID={`${testID}-search-clear`}>
                      <MaterialCommunityIcons name="close-circle" size={20} color={colors.muted} />
                    </Pressable>
                  ) : (
                    <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                      <MaterialCommunityIcons name="magnify" size={22} color={colors.muted} />
                    </View>
                  )
                }
              />
            </View>
          ) : null}
          <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
            {searchable && words.length && !shown.length ? (
              <Text style={[styles.sheetOptionSub, { color: colors.muted, paddingVertical: spacing.md, textAlign: "center" }]} testID={`${testID}-no-results`}>
                Nessun risultato per «{query.trim()}»
              </Text>
            ) : null}
            {shown.map((opt) => (
              <Pressable
                key={opt.value}
                testID={`${testID}-option-${opt.value}`}
                accessibilityRole="button"
                onPress={() => {
                  onSelect(opt.value);
                  close();
                }}
                style={({ pressed }) => [styles.sheetOption, pressed && { opacity: 0.7 }, { borderBottomColor: colors.divider }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sheetOptionLabel, { color: colors.onSurface }]}>{opt.label}</Text>
                  {opt.sub ? <Text style={[styles.sheetOptionSub, { color: colors.muted }]}>{opt.sub}</Text> : null}
                </View>
                {value === opt.value ? <MaterialCommunityIcons name="check" size={20} color={colors.brandPrimary} /> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// Conferma azione critica (mai Alert nativo).
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = "Elimina",
  onConfirm,
  onCancel,
  loading,
  destructive = true,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.confirmOverlay}>
        <View style={[styles.confirmPanel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
          <Text style={styles.confirmTitle}>{title}</Text>
          <Text style={[styles.confirmMessage, { color: colors.onSurfaceSecondary }]}>{message}</Text>
          <View style={styles.confirmActions}>
            <Button label="Annulla" variant="secondary" size="sm" onPress={onCancel} testID="confirm-cancel-button" style={{ flex: 1 }} />
            <Button label={confirmLabel} variant={destructive ? "danger" : "primary"} size="sm" onPress={onConfirm} loading={loading} testID="confirm-delete-button" style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Stati: loading / empty / errore
// ---------------------------------------------------------------------------

export function LoadingView({ label = "Caricamento…" }: { label?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.stateView} testID="loading-view">
      <ActivityIndicator size="large" color={colors.brandPrimary} />
      <Text style={[styles.stateText, { color: colors.muted }]}>{label}</Text>
    </View>
  );
}

export function BrandSplash() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.screen, styles.splash, { backgroundColor: colors.surface }]} testID="brand-splash">
      <View style={[styles.logoBox, { backgroundColor: colors.brandPrimary }]}>
        <MaterialCommunityIcons name="wrench" size={36} color={colors.onBrandPrimary} />
      </View>
      <Text style={[styles.splashTitle, { color: colors.onSurface }]}>DieselTech Pro</Text>
      <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 24 }} />
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  testID,
}: {
  icon: string;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.stateView} testID={testID ?? "empty-state"}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceTertiary }]}>
        <MaterialCommunityIcons name={icon as any} size={32} color={colors.brandPrimary} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>{title}</Text>
      {message ? <Text style={[styles.emptyMessage, { color: colors.muted }]}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} icon="plus" testID={`${testID}-action`} style={{ marginTop: spacing.md }} />
      ) : null}
    </View>
  );
}

export function ErrorBanner({ message = "Errore di connessione al database officina", onRetry }: { message?: string; onRetry?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.errorBanner, { backgroundColor: colors.surfaceSecondary, borderColor: colors.error }]} testID="error-banner">
      <MaterialCommunityIcons name="alert-circle" size={22} color={colors.error} />
      <Text style={[styles.errorText, { color: colors.onSurface }]}>{message}</Text>
      {onRetry ? <Button label="Riprova" variant="secondary" size="sm" onPress={onRetry} testID="error-retry-button" /> : null}
    </View>
  );
}

// Barra di progresso mini (giacenze, pagamenti fattura).
export function MiniBar({ ratio, tone = "brand" }: { ratio: number; tone?: Tone }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const clamped = Math.max(0, Math.min(1, ratio));
  const fill = { success: colors.success, warning: colors.warning, error: colors.error, info: colors.info, brand: colors.brandPrimary, neutral: colors.muted }[tone];
  return (
    <View style={[styles.barTrack, { backgroundColor: colors.surfaceTertiary }]}>
      <View style={[styles.barFill, { backgroundColor: fill, width: `${Math.round(clamped * 100)}%` }]} />
    </View>
  );
}

export function StatCard({ label, value, icon, tone = "brand", onPress, testID }: { label: string; value: string; icon: string; tone?: Tone; onPress?: () => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const iconColor = {
    success: colors.success,
    warning: colors.warning,
    error: colors.error,
    info: colors.info,
    brand: colors.brandPrimary,
    neutral: colors.onSurfaceSecondary,
  }[tone];
  return (
    <Card onPress={onPress} testID={testID} style={styles.statCard}>
      <View style={styles.statTop}>
        <MaterialCommunityIcons name={icon as any} size={20} color={iconColor} />
        <Text style={[styles.statLabel, { color: colors.muted }]}>{label}</Text>
      </View>
      <Text style={[styles.statValue, { color: colors.onSurface }]}>{value}</Text>
    </Card>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {action}
    </View>
  );
}

export function SwitchRow({ label, value, onChange, testID }: { label: string; value: boolean; onChange: (v: boolean) => void; testID: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.switchRow}>
      <Text style={[styles.switchLabel, { color: colors.onSurface }]}>{label}</Text>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.brandPrimary }}
        thumbColor={value ? colors.onBrandPrimary : colors.muted}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const useStyles = makeStyles((colors: ThemeColors) => ({
  screen: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, backgroundColor: colors.surface },
  headerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48 },
  headerSpacer: { width: 44 },
  headerTitles: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
  headerTitle: { fontFamily: fonts.displayBold, fontSize: 26, color: colors.onSurface, textTransform: "uppercase", letterSpacing: 0.5, lineHeight: 30 },
  headerSubtitle: { fontSize: fontSizes.sm, color: colors.muted, marginTop: 0 },
  button: { borderRadius: radius.md, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: spacing.sm },
  buttonMd: { height: 50, paddingHorizontal: spacing.lg },
  buttonSm: { height: 44, paddingHorizontal: spacing.md },
  buttonLabel: { fontSize: fontSizes.lg, fontWeight: "700" },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  fab: {
    position: "absolute",
    right: 16,
    height: 52,
    borderRadius: radius.pill,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  fabLabel: { fontSize: fontSizes.lg, fontWeight: "700" },
  chip: { height: 36, borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  chipLabel: { fontSize: fontSizes.base, fontWeight: "600" },
  chipRow: { flexGrow: 0, flexShrink: 0, height: 56 },
  chipRowContent: { gap: spacing.sm, paddingHorizontal: spacing.lg, alignItems: "center", height: 56 },
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start" },
  badgeLabel: { fontSize: fontSizes.sm, fontWeight: "700" },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg },
  label: { fontSize: fontSizes.sm, color: colors.muted, marginBottom: 6, fontWeight: "600" },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, height: 48, fontSize: fontSizes.lg, color: colors.onSurface },
  inputMultiline: { height: 90, paddingTop: spacing.md, textAlignVertical: "top" },
  inputText: { fontSize: fontSizes.lg, flex: 1 },
  helper: { fontSize: fontSizes.sm, marginTop: 4 },
  dateField: { gap: 0 },
  sheetOverlay: { flex: 1, justifyContent: "flex-end" },
  sheetBackdropPress: { flex: 1 },
  sheetPanel: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1, paddingTop: spacing.lg, paddingHorizontal: spacing.lg },
  sheetTitle: { fontFamily: fonts.displayBold, fontSize: fontSizes.xl, color: colors.onSurface, textTransform: "uppercase", marginBottom: spacing.md },
  sheetOption: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.md, borderBottomWidth: 1 },
  sheetOptionLabel: { fontSize: fontSizes.lg, fontWeight: "600" },
  sheetOptionSub: { fontSize: fontSizes.sm, marginTop: 2 },
  confirmOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  confirmPanel: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, width: "100%", maxWidth: 420, gap: spacing.md },
  confirmTitle: { fontFamily: fonts.displayBold, fontSize: fontSizes.xl, color: colors.onSurface, textTransform: "uppercase" },
  confirmMessage: { fontSize: fontSizes.base, lineHeight: 20 },
  confirmActions: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xs },
  stateView: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.md, minHeight: 280 },
  stateText: { fontSize: fontSizes.base },
  splash: { alignItems: "center", justifyContent: "center" },
  logoBox: { width: 72, height: 72, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  splashTitle: { fontFamily: fonts.displayBold, fontSize: 32, textTransform: "uppercase", letterSpacing: 1, marginTop: spacing.lg },
  emptyIcon: { width: 64, height: 64, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: fontSizes.lg, fontWeight: "700", textAlign: "center" },
  emptyMessage: { fontSize: fontSizes.base, textAlign: "center" },
  errorBanner: { margin: spacing.lg, borderRadius: radius.md, borderWidth: 1, padding: spacing.lg, flexDirection: "row", alignItems: "center", gap: spacing.md, flexWrap: "wrap" },
  errorText: { fontSize: fontSizes.base, flex: 1, minWidth: 180 },
  barTrack: { height: 6, borderRadius: radius.pill, overflow: "hidden", flex: 1 },
  barFill: { height: 6, borderRadius: radius.pill },
  statCard: { flexBasis: "46%", flexGrow: 1, gap: spacing.sm },
  statTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  statLabel: { fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.4, flexShrink: 1 },
  statValue: { fontFamily: fonts.displayBold, fontSize: 30, lineHeight: 32 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.md, marginBottom: spacing.sm },
  sectionTitle: { fontFamily: fonts.displayBold, fontSize: fontSizes.xl, color: colors.onSurface, textTransform: "uppercase", letterSpacing: 0.5 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  switchLabel: { fontSize: fontSizes.base },
}));
