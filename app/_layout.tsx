import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { LogBox, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useEffect } from "react";

import { ErrorBoundary } from "@/src/components/error-boundary";
import { IntroAnimation } from "@/src/components/intro-animation";
import { AppDrawer } from "@/src/components/app-drawer";
import { ToastProvider } from "@/src/components/toast";
import { AuthProvider } from "@/src/lib/auth";
import { loadLab } from "@/src/lib/lab";
import { loadPrefs } from "@/src/lib/prefs";
import { autoLocalWarehouse } from "@/src/components/local-warehouse-card";
import { StatusBar } from "expo-status-bar";
import { queryClient } from "@/src/query-client";
import { useLook, useTheme } from "@/src/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

// Disable logbox errors etc so that users can see the app
// and agent works as expected.
LogBox.ignoreAllLogs(true)

export default function RootLayout() {
  const { colors, scheme } = useTheme();
  const look = useLook();
  useEffect(() => {
    void loadPrefs().then(() => loadLab());
    void autoLocalWarehouse(); // magazzino sul telefono in automatico (la prima volta che c'è rete)
  }, []);
  // Barlow Condensed (4 pesi) per i titoli; corpo con font di sistema.
  const [fontsLoaded, fontError] = useFonts({
    "BarlowCondensed": require("../assets/fonts/BarlowCondensed-Regular.ttf"),
    "BarlowCondensed-Medium": require("../assets/fonts/BarlowCondensed-Medium.ttf"),
    "BarlowCondensed-SemiBold": require("../assets/fonts/BarlowCondensed-SemiBold.ttf"),
    "BarlowCondensed-Bold": require("../assets/fonts/BarlowCondensed-Bold.ttf"),
  });
  const fontsReady = fontsLoaded || !!fontError;

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);

  // One app level ErrorBoundary; a render crash shows a reload screen
  // instead of a blank app. GestureHandlerRootView must wrap the whole tree
  // or any gesture/swipe/drawer screen crashes in Expo Go.
  return (
    <GestureHandlerRootView style={styles.root}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <KeyboardProvider>
            <AuthProvider>
              <ToastProvider>
                <StatusBar style={scheme === "light" ? "dark" : "light"} />
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.surface },
                    animation: look.motion ? (look.weight === "ricco" ? "slide_from_right" : "fade") : "none",
                    animationDuration: look.duration || undefined,
                  }}
                />
                <AppDrawer />
                {fontsReady ? <IntroAnimation /> : null}
              </ToastProvider>
            </AuthProvider>
          </KeyboardProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
