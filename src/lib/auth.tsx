// App privata senza schermata di accesso: si entra direttamente come titolare.
// Con il server: profilo letto da /api/auth/me (chiave fissa dell'app). Senza server: ultimo profilo salvato o profilo locale.
// Se è impostato il PIN del telefono, all'apertura lo chiede.

import { queryClient } from "@/src/query-client";
import { api, servedFromCache } from "@/src/lib/api";
import { getCachedUser, hasPin, saveCachedUser, verifyPin, type PinResult } from "@/src/lib/device-pin";
import { PinUnlock } from "@/src/components/pin-unlock";
import type { User } from "@/src/lib/types";
import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from "react";

import { BrandSplash } from "@/src/components/ui";

const LOCAL_USER = { id: "local", name: "Titolare", email: "", role: "admin" } as User;

interface AuthContextValue {
  ready: boolean;
  user: User;
  locked: boolean;
  offline: boolean;
  unlock: (pin: string) => Promise<PinResult>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve essere usato dentro AuthProvider");
  return ctx;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User>(LOCAL_USER);
  const [locked, setLocked] = useState(false);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const me = await api.get<User>("/api/auth/me");
      setUser(me);
      setOffline(servedFromCache);
      saveCachedUser(me).catch(() => {});
    } catch {
      // server assente o non raggiungibile: l'app funziona lo stesso con i dati del telefono
      setUser((await getCachedUser()) ?? LOCAL_USER);
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const cached = await getCachedUser();
      if (cached && mounted) setUser(cached);
      if (await hasPin()) setLocked(true);
      if (mounted) setReady(true); // la Home si apre subito, il profilo si aggiorna dopo
      await refresh();
    })();
    return () => {
      mounted = false;
    };
  }, [refresh]);

  const unlock = useCallback(async (pin: string) => {
    const res = await verifyPin(pin);
    if (res.ok) {
      setLocked(false);
      queryClient.invalidateQueries();
    }
    return res;
  }, []);

  return <AuthContext.Provider value={{ ready, user, locked, offline, unlock, refresh }}>{children}</AuthContext.Provider>;
}

// Wrapper per le schermate: splash durante l'avvio, PIN se impostato.
export function Protected({ children }: PropsWithChildren) {
  const { ready, locked } = useAuth();
  if (!ready) return <BrandSplash />;
  if (locked) return <PinUnlock />;
  return <>{children}</>;
}
