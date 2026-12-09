// Salvataggio della password nel gestore password del browser (Google Password Manager su Chrome/Brave/Android)
// tramite Credential Management API. Su app nativa ci pensa il servizio di compilazione automatica di Google
// grazie a autoComplete/textContentType sui campi.

type PwdCredCtor = new (data: { id: string; password: string; name?: string }) => Credential;

function api(): { ctor: PwdCredCtor; creds: CredentialsContainer } | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") return null;
  const ctor = (window as unknown as { PasswordCredential?: PwdCredCtor }).PasswordCredential;
  if (!ctor || !navigator.credentials) return null;
  return { ctor, creds: navigator.credentials };
}

export const canSavePassword = () => api() !== null;

// Propone "Salvare la password?" del browser dopo un accesso riuscito
export async function savePassword(email: string, password: string): Promise<boolean> {
  const a = api();
  if (!a) return false;
  try {
    await a.creds.store(new a.ctor({ id: email, password, name: email }));
    return true;
  } catch {
    return false;
  }
}

// Recupera le credenziali salvate (il browser mostra la scelta dell'account)
export async function getSavedPassword(): Promise<{ email: string; password: string } | null> {
  const a = api();
  if (!a) return null;
  try {
    const c = (await a.creds.get({ password: true, mediation: "optional" } as CredentialRequestOptions)) as (Credential & { password?: string }) | null;
    return c && c.type === "password" && c.password ? { email: c.id, password: c.password } : null;
  } catch {
    return null;
  }
}
