// Toast overlay montato sopra tutto l'albero (mai Alert nativo).

import { Animated, StyleSheet, Text, View } from "react-native";
import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, radius, useLook, useTheme } from "@/src/theme";
import { feedback } from "@/src/lib/feedback";

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const ToastContext = createContext<{ show: (message: string, tone?: ToastTone) => void } | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast deve essere usato dentro ToastProvider");
  return ctx;
}

export function ToastProvider({ children }: PropsWithChildren) {
  const { colors } = useTheme();
  const [toast, setToast] = useState<ToastItem | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const counter = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const styles = useStyles();
  const look = useLook();

  // conferma: toast + vibrazione discreta (se attiva)
  const show = (message: string, tone: ToastTone = "success") => {
    counter.current += 1;
    if (tone !== "info") feedback(tone);
    setToast({ id: counter.current, message, tone });
  };

  useEffect(() => {
    if (!toast) return;
    opacity.setValue(0);
    Animated.timing(opacity, { toValue: 1, duration: look.motion ? 180 : 0, useNativeDriver: true }).start();
    hideTimer.current = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: look.motion ? 220 : 0, useNativeDriver: true }).start(() => setToast(null));
    }, 2400);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [toast, opacity, look.motion]);

  const toneColor = toast
    ? toast.tone === "success"
      ? colors.success
      : toast.tone === "error"
        ? colors.error
        : colors.info
    : colors.info;

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          testID="toast"
          style={[styles.toast, { backgroundColor: toneColor, bottom: insets.bottom + 90, opacity }]}
        >
          <Text style={[styles.text, { color: toast.tone === "success" ? colors.onSuccess : toast.tone === "error" ? colors.onError : colors.onInfo }]}>
            {toast.message}
          </Text>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

const useStyles = makeStyles((colors) => ({
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 16,
    shadowColor: colors.surfaceInverse,
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  text: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
  },
}));
