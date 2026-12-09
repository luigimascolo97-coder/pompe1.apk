import { Platform } from "react-native";

// iOS 26+ renders the native liquid-glass tab bar; everything else uses the
// classic JS <Tabs>. Defined once, imported by the tabs layout and tab screens.
export const usesNativeTabs =
  Platform.OS === "ios" && parseInt(String(Platform.Version), 10) >= 26;

// Torna indietro; se non c'è cronologia (refresh o deep link) va alla Home.
export function safeBack(router: { canGoBack: () => boolean; back: () => void; replace: (href: any) => void }) {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}
