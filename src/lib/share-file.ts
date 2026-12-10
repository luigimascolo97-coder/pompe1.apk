// Scarica un file protetto dal backend e lo condivide (WhatsApp, email, Drive…) o lo salva.
// Telefono: download nella cache + foglio di condivisione di sistema. Web: condivisione del browser o download.

import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { getToken } from "@/src/lib/api";

const safeName = (n: string) => n.replace(/[^\w.\- ]/g, "_").slice(0, 80) || "file";

async function webBlob(path: string): Promise<Blob> {
  if (!process.env.EXPO_PUBLIC_BACKEND_URL) throw new Error("File sul server dell'officina: non disponibile in modalità solo telefono");
  const token = await getToken();
  const res = await fetch(`${process.env.EXPO_PUBLIC_BACKEND_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
  if (!res.ok) throw new Error("File non disponibile, riprova");
  return res.blob();
}

function webDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function nativeFile(path: string, name: string): Promise<File> {
  if (!process.env.EXPO_PUBLIC_BACKEND_URL) throw new Error("File sul server dell'officina: non disponibile in modalità solo telefono");
  const token = await getToken();
  const dir = new Directory(Paths.cache, "condivisi");
  if (!dir.exists) dir.create({ intermediates: true });
  const dest = new File(dir, safeName(name));
  if (dest.exists) dest.delete();
  return File.downloadFileAsync(`${process.env.EXPO_PUBLIC_BACKEND_URL}${path}?token=${encodeURIComponent(token ?? "")}`, dest);
}

// "share" apre il foglio di condivisione; "save" scarica (telefono: condivisione con "Salva su File")
export async function shareAuthedFile(path: string, name: string, mime: string, mode: "share" | "save", title?: string): Promise<"shared" | "downloaded"> {
  if (Platform.OS === "web") {
    const blob = await webBlob(path);
    const file = new window.File([blob], safeName(name), { type: mime });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (mode === "share" && nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: title ?? name });
        return "shared";
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return "shared";
      }
    }
    webDownload(blob, safeName(name));
    return "downloaded";
  }
  const f = await nativeFile(path, name);
  if (!(await Sharing.isAvailableAsync())) throw new Error("Condivisione non disponibile su questo dispositivo");
  await Sharing.shareAsync(f.uri, { mimeType: mime, dialogTitle: title ?? (mode === "save" ? "Salva il file" : "Condividi"), UTI: mime === "application/pdf" ? "com.adobe.pdf" : undefined });
  return "shared";
}
