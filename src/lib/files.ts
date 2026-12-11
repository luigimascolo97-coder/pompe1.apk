// Apertura file protetti (PDF fatture, tarature): il viewer di sistema non invia header, quindi token in query.

import * as Sharing from "expo-sharing";
import { Linking, Platform } from "react-native";

import { getToken } from "@/src/lib/api";

export async function openAuthedFile(path: string): Promise<void> {
  if (!process.env.EXPO_PUBLIC_BACKEND_URL) throw new Error("File non presente su questo telefono");
  const token = await getToken();
  await Linking.openURL(`${process.env.EXPO_PUBLIC_BACKEND_URL}${path}?token=${encodeURIComponent(token ?? "")}`);
}

// file salvato sul telefono (tarature caricate senza server): visualizzatore / condivisione di sistema
export async function openLocalRef(ref: string, mime: string, title = "Apri file"): Promise<void> {
  if (Platform.OS === "web") {
    window.open(ref, "_blank");
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("Apertura file non disponibile su questo dispositivo");
  await Sharing.shareAsync(ref, { mimeType: mime, dialogTitle: title, UTI: mime === "application/pdf" ? "com.adobe.pdf" : undefined });
}

// tabella di taratura: copia del telefono se c'è, altrimenti dal server
export const openCalibration = (c: { id: string; mime: string; local_ref?: string; pump_code?: string }) =>
  c.local_ref ? openLocalRef(c.local_ref, c.mime, `Taratura ${c.pump_code ?? ""}`) : openAuthedFile(`/api/calibrations/${c.id}/file`);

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
