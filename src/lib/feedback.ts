// Feedback tattile discreto alla conferma delle operazioni (rispetta le preferenze; mai sul web).
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

import { getPrefs } from "@/src/lib/prefs";

export function feedback(kind: "success" | "error" | "select") {
  const p = getPrefs();
  if (Platform.OS === "web" || !p.haptics) return;
  try {
    if (kind === "select") void Haptics.selectionAsync();
    else void Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  } catch {
    // dispositivo senza vibrazione
  }
}
