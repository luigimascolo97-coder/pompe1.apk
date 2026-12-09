// Accesso con Google gestito da Emergent: apertura del login e lettura del session_id dal ritorno.

import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

WebBrowser.maybeCompleteAuthSession();

const AUTH_URL = "https://auth.emergentagent.com/";

export function extractSessionId(url: string | null | undefined): string | null {
  const m = (url ?? "").match(/[?#&]session_id=([^&#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

// Web: session_id nell'URL dopo il ritorno da Google
export function webSessionId(): string | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  return extractSessionId(window.location.hash) ?? extractSessionId(window.location.search);
}

export function cleanWebSessionId() {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  const u = new URL(window.location.href);
  u.searchParams.delete("session_id");
  const hash = u.hash.replace(/^#/, "").split("&").filter((p) => p && !p.startsWith("session_id=")).join("&");
  u.hash = hash ? `#${hash}` : "";
  window.history.replaceState(window.history.state, "", u.toString());
}

// Mobile: restituisce il session_id (o null se annullato). Sul web reindirizza la pagina.
export async function openGoogleLogin(): Promise<string | null> {
  if (Platform.OS === "web") {
    const redirect = window.location.origin + "/";
    window.location.href = `${AUTH_URL}?redirect=${encodeURIComponent(redirect)}`;
    return null;
  }
  const redirect = Linking.createURL("");
  let captured: string | null = null;
  const sub = Linking.addEventListener("url", ({ url }) => {
    captured = captured ?? extractSessionId(url);
  });
  try {
    const result = await WebBrowser.openAuthSessionAsync(`${AUTH_URL}?redirect=${encodeURIComponent(redirect)}`, redirect);
    const fromResult = result.type === "success" ? extractSessionId(result.url) : null;
    return fromResult ?? captured ?? extractSessionId(await Linking.getInitialURL());
  } finally {
    sub.remove();
  }
}
