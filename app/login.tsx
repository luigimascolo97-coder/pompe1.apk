import { Redirect } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

import { Button, Input, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useAuth } from "@/src/lib/auth";
import { canSavePassword, getSavedPassword, savePassword } from "@/src/lib/saved-login";
import { makeStyles, spacing, fonts, fontSizes, useTheme } from "@/src/theme";

export default function LoginScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { user, ready, signIn, signInWithGoogle, googleError } = useAuth();
  const [gBusy, setGBusy] = useState(false);
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(true);
  const savable = canSavePassword();

  if (ready && user) return <Redirect href="/" />;

  const login = async (em: string, pw: string) => {
    setBusy(true);
    setError(null);
    try {
      await signIn(em, pw);
      if (remember && savable) savePassword(em.trim(), pw); // il browser propone di salvarla nel tuo account Google
    } catch (e) {
      setError(e instanceof Error ? e.message : "Accesso non riuscito");
    } finally {
      setBusy(false);
    }
  };
  const useSaved = async () => {
    const c = await getSavedPassword();
    if (!c) {
      setError("Nessuna password salvata trovata in questo browser");
      return;
    }
    setEmail(c.email);
    setPassword(c.password);
    login(c.email, c.password);
  };

  const submit = () => {
    if (!email.trim() || !password) {
      setError("Inserisci email o nome utente e password");
      return;
    }
    login(email, password);
  };

  return (
    <Screen testID="login-screen">
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 48 }]}
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.logoRow}>
          <View style={[styles.logoBox, { backgroundColor: colors.brandPrimary }]}>
            <MaterialCommunityIcons name="wrench" size={34} color={colors.onBrandPrimary} />
          </View>
          <Text style={styles.title}>DieselTech Pro</Text>
          <Text style={styles.subtitle}>Gestione officina · Pompe & Iniettori</Text>
        </View>

        <View style={styles.form}>
          <Input
            label="Email o nome utente"
            testID="login-email-input"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete={Platform.OS === "web" ? "username" : "email"}
            textContentType="username"
            importantForAutofill="yes"
            autoCorrect={false}
            placeholder="admin oppure nome@officina.it"
          />
          <Input
            label="Password"
            testID="login-password-input"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPwd}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={Platform.OS === "web" ? "current-password" : "password"}
            textContentType="password"
            importantForAutofill="yes"
            placeholder="••••••••"
            onSubmitEditing={submit}
            right={
              <Pressable
                onPress={() => setShowPwd((v) => !v)}
                hitSlop={8}
                style={styles.eye}
                accessibilityRole="button"
                accessibilityLabel={showPwd ? "Nascondi password" : "Mostra password"}
                testID="login-password-toggle"
              >
                <MaterialCommunityIcons name={showPwd ? "eye-off-outline" : "eye-outline"} size={24} color={colors.muted} />
              </Pressable>
            }
          />
          <View style={styles.rememberRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rememberTitle}>Salva la password su Google</Text>
              <Text style={styles.rememberSub}>
                {savable || Platform.OS !== "web" ? "La prossima volta accedi con un tocco dal gestore password" : "Il browser ti proporrà di salvarla, se lo supporta"}
              </Text>
            </View>
            <Switch value={remember} onValueChange={setRemember} testID="login-remember-switch" trackColor={{ true: colors.brandPrimary, false: colors.border }} />
          </View>
          {error || googleError ? (
            <Text style={[styles.error, { color: colors.error }]} testID="login-error">
              {error || googleError}
            </Text>
          ) : null}
          <Button label="Accedi" icon="arrow-right" onPress={submit} loading={busy} full testID="login-submit-button" style={{ marginTop: spacing.sm }} />
          <View style={styles.orRow}>
            <View style={[styles.orLine, { backgroundColor: colors.border }]} />
            <Text style={styles.rememberSub}>oppure</Text>
            <View style={[styles.orLine, { backgroundColor: colors.border }]} />
          </View>
          <Button
            label="Accedi con Google"
            icon="google"
            variant="secondary"
            full
            loading={gBusy}
            disabled={busy}
            onPress={async () => {
              setError(null);
              setGBusy(true);
              try {
                await signInWithGoogle();
              } finally {
                setGBusy(false);
              }
            }}
            testID="login-google-button"
          />
          {savable ? (
            <Button label="Usa password salvata" icon="key-outline" variant="secondary" onPress={useSaved} disabled={busy} full testID="login-saved-button" />
          ) : null}
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    gap: spacing.xl,
  },
  logoRow: { alignItems: "center", gap: spacing.md },
  logoBox: { width: 72, height: 72, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.displayBold, fontSize: 34, color: colors.onSurface, textTransform: "uppercase", letterSpacing: 1 },
  subtitle: { fontSize: fontSizes.base, color: colors.muted, marginTop: -spacing.sm },
  form: { gap: spacing.lg, width: "100%", maxWidth: 420, alignSelf: "center" },
  error: { fontSize: fontSizes.base, textAlign: "center" },
  eye: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  rememberRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rememberTitle: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  orRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  orLine: { flex: 1, height: 1 },
  rememberSub: { color: colors.muted, fontSize: fontSizes.sm },
}));
