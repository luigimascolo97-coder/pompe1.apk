// Apertura file protetti (PDF fatture, tarature): il viewer di sistema non invia header, quindi token in query.

import { Linking } from "react-native";

import { getToken } from "@/src/lib/api";

export async function openAuthedFile(path: string): Promise<void> {
  if (!process.env.EXPO_PUBLIC_BACKEND_URL) throw new Error("File sul server dell'officina: non disponibile in modalità solo telefono");
  const token = await getToken();
  await Linking.openURL(`${process.env.EXPO_PUBLIC_BACKEND_URL}${path}?token=${encodeURIComponent(token ?? "")}`);
}

export async function authHeaders(): Promise<Record<string, string> | undefined> {
  const token = await getToken();
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

export async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    return typeof body?.detail === "string" ? body.detail : fallback;
  } catch {
    return fallback;
  }
}
