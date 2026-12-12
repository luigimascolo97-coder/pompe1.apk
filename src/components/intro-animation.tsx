// Animazione di apertura (meno di 2 secondi): una chiave inglese accosta il secondo ingranaggio al primo, lo stringe e i due girano insieme.
// Con le animazioni disattivate in Impostazioni > Aspetto non viene mostrata.
import { useEffect, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, Text, View } from "react-native";

import { MaterialCommunityIcons } from "@/src/components/ui";
import { useSettings } from "@/src/components/brand";
import { lab, loadLab, useLab } from "@/src/lib/lab";
import { loadPrefs } from "@/src/lib/prefs";
import { fonts, useTheme } from "@/src/theme";

const GEAR = 104;
const MESH = GEAR * 0.84; // distanza tra i centri: i denti si incastrano
const native = Platform.OS !== "web";

export function IntroAnimation() {
  const { colors } = useTheme();
  const [done, setDone] = useState(false);
  // enter: primo ingranaggio · join: il secondo si accosta spinto dalla chiave · tighten: colpo di chiave
  // wrench: la chiave compare e se ne va · spin: girano insieme
  const [{ enter, join, tighten, wrench, spin, title, fade }] = useState(() => ({
    enter: new Animated.Value(0), join: new Animated.Value(0), tighten: new Animated.Value(0), wrench: new Animated.Value(0),
    spin: new Animated.Value(0), title: new Animated.Value(0), fade: new Animated.Value(1),
  }));

  useEffect(() => {
    let alive = true;
    const t = (v: Animated.Value, toValue: number, ms: number, easing = Easing.out(Easing.cubic)) => Animated.timing(v, { toValue, duration: ms * (lab("introSpeed") === "rapida" ? 0.55 : 1), easing, useNativeDriver: native });
    void loadPrefs().then(async (p) => {
      await loadLab();
      if (!alive) return;
      if (!p.animations || !lab("intro")) return setDone(true);
      Animated.sequence([
        Animated.parallel([t(enter, 1, 260, Easing.out(Easing.back(1.6))), t(wrench, 1, 260)]),
        t(join, 1, 380, Easing.inOut(Easing.cubic)),
        t(tighten, 1, 240, Easing.out(Easing.back(2))),
        Animated.parallel([t(wrench, 0, 200), t(spin, 1, 720, Easing.inOut(Easing.cubic)), t(title, 1, 320)]),
        t(fade, 0, 220, Easing.in(Easing.quad)),
      ]).start(() => alive && setDone(true));
    });
    return () => {
      alive = false;
    };
  }, [enter, join, tighten, wrench, spin, title, fade]);

  const brand = !!useLab().introBrand;
  const name = useSettings().data?.name?.trim();
  if (done) return null;
  const deg = (v: Animated.Value, to: string, from = "0deg") => v.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const gap = join.interpolate({ inputRange: [0, 1], outputRange: [150, 0] });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.wrap, { backgroundColor: colors.surface, opacity: fade }]} pointerEvents="none" testID="intro-animation">
      <View style={styles.stage}>
        <Animated.View style={[styles.gear, { left: 0, opacity: enter, transform: [{ scale: enter }, { rotate: deg(spin, "270deg") }] }]}>
          <MaterialCommunityIcons name="cog" size={GEAR} color={colors.brandPrimary} />
        </Animated.View>
        <Animated.View style={[styles.gear, { left: MESH, opacity: enter, transform: [{ translateX: gap }, { rotate: deg(spin, "-240deg", "30deg") }] }]}>
          <MaterialCommunityIcons name="cog" size={GEAR} color={colors.onSurfaceSecondary} />
        </Animated.View>
        <Animated.View style={[styles.wrench, { opacity: wrench, transform: [{ translateX: gap }, { rotate: deg(tighten, "-38deg", "12deg") }] }]}>
          <MaterialCommunityIcons name="wrench" size={72} color={colors.onSurface} />
        </Animated.View>
      </View>
      <Animated.Text style={[styles.title, { color: colors.onSurface, opacity: title, transform: [{ translateY: title.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>{brand ? (name || "DIESEL SERVICE").toUpperCase() : ""}</Animated.Text>
      {brand ? <Text style={[styles.sub, { color: colors.muted }]}>Pompe · Iniettori · Officina</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center", zIndex: 1000, elevation: 1000 },
  stage: { width: MESH + GEAR, height: GEAR + 40 },
  gear: { position: "absolute", top: 20, width: GEAR, height: GEAR, alignItems: "center", justifyContent: "center" },
  wrench: { position: "absolute", top: -6, left: MESH + GEAR * 0.55 },
  title: { fontFamily: fonts.displayBold, fontSize: 30, letterSpacing: 2, marginTop: 20, textAlign: "center", paddingHorizontal: 24 },
  sub: { fontSize: 13, letterSpacing: 1, marginTop: 2 },
});
