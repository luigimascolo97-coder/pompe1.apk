// Auth context: sessione utente, login/logout, redirect per route protette.

import { queryClient } from "@/src/query-client";
import { storage } from "@/src/utils/storage";
import { api, googleSessionRequest, loginRequest, setOnUnauthorized } from "@/src/lib/api";
import { cleanWebSessionId, extractSessionId, openGoogleLogin, webSessionId } from "@/src/lib/google-auth";
import * as Linking from "expo-linking";
import { Platform } from "react-native";
import type { User } from "@/src/lib/types";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { Redirect } from "expo-router";

import { BrandSplash } from "@/src/components/ui";

interface AuthContextValue {
  ready: boolean;
  user: User | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  googleError: string | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve essere usato dentro AuthProvider");
  return ctx;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const signOutRef = useRef<() => void>(() => {});
  const usedSessions = useRef(new Set<string>());

  // scambia il session_id una sola volta (deep link e risultato possono arrivare entrambi)
  const exchange = useCallback(async (sid: string | null): Promise<boolean> => {
    if (!sid || usedSessions.current.has(sid)) return false;
    usedSessions.current.add(sid);
    try {
      const u = await googleSessionRequest(sid);
      queryClient.clear();
      setGoogleError(null);
      setUser(u);
      return true;
    } catch (e) {
      setGoogleError(e instanceof Error ? e.message : "Accesso con Google non riuscito");
      return false;
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post("/api/auth/logout", {});
    } catch {
      // sessione già scaduta
    }
    await storage.secureRemove("auth_token");
    setUser(null);
    queryClient.clear();
  }, []);

  signOutRef.current = () => {
    void signOut();
  };

  useEffect(() => {
    setOnUnauthorized(() => signOutRef.current());
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const sid = webSessionId() ?? (Platform.OS !== "web" ? extractSessionId(await Linking.getInitialURL()) : null);
      if (sid) {
        const ok = await exchange(sid);
        if (ok) cleanWebSessionId();
        if (ok && mounted) {
          setReady(true);
          return;
        }
      }
      const token = await storage.secureGet("auth_token", null);
      if (token) {
        try {
          const me = await api.get<User>("/api/auth/me");
          if (mounted) setUser(me);
        } catch {
          await storage.secureRemove("auth_token");
        }
      }
      if (mounted) setReady(true);
    })();
    return () => {
      mounted = false;
    };
  }, [exchange]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = Linking.addEventListener("url", ({ url }) => void exchange(extractSessionId(url)));
    return () => sub.remove();
  }, [exchange]);

  const signInWithGoogle = useCallback(async () => {
    setGoogleError(null);
    const sid = await openGoogleLogin();
    if (sid) await exchange(sid);
  }, [exchange]);

  const signIn = useCallback(async (email: string, password: string) => {
    const u = await loginRequest(email.trim(), password);
    queryClient.clear();
    setUser(u);
  }, []);

  return <AuthContext.Provider value={{ ready, user, signIn, signOut, signInWithGoogle, googleError }}>{children}</AuthContext.Provider>;
}

// Wrapper per le schermate riservate: splash durante il boot, redirect al login senza sessione.
export function Protected({ children }: PropsWithChildren) {
  const { ready, user } = useAuth();
  if (!ready) return <BrandSplash />;
  if (!user) return <Redirect href="/login" />;
  return <>{children}</>;
}
