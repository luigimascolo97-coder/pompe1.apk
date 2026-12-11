// Ponte verso il modulo nativo "LanSync" (modules/lan-sync): presente solo nell'app Android installata.
// Su web / Expo Go è assente e l'app mostra solo esportazione e importazione manuale.
import { requireOptionalNativeModule } from "expo";

interface LanSyncNative {
  startHost(data: string, info: string): Promise<string[]>;
  stopHost(): Promise<void>;
  discover(timeoutMs: number): Promise<{ host: string; info: string }[]>;
  download(host: string): Promise<string>;
  localIps(): Promise<string[]>;
}

const native = requireOptionalNativeModule<LanSyncNative>("LanSync");

export const lanAvailable = !!native;

// annuncio leggero inviato in broadcast (il file vero viaggia solo quando chi riceve lo chiede)
export interface LanInfo {
  app: "dieseltech";
  name: string;
  created_at: string;
  counts: Record<string, number>;
  size: number;
}

export interface LanPeer {
  host: string;
  info: LanInfo;
}

export async function startSharing(json: string, info: LanInfo): Promise<string[]> {
  if (!native) throw new Error("Disponibile nell'app installata sul dispositivo");
  return native.startHost(json, JSON.stringify(info));
}

export async function stopSharing() {
  await native?.stopHost().catch(() => {});
}

export async function findPeers(ms = 2500): Promise<LanPeer[]> {
  if (!native) return [];
  const raw = await native.discover(ms);
  const out: LanPeer[] = [];
  for (const r of raw) {
    try {
      const info = JSON.parse(r.info) as LanInfo;
      if (info?.app === "dieseltech") out.push({ host: r.host, info });
    } catch {
      // annuncio di un'altra app: ignorato
    }
  }
  return out;
}

export async function receiveFrom(host: string): Promise<string> {
  if (!native) throw new Error("Disponibile nell'app installata sul dispositivo");
  const text = await native.download(host.trim());
  if (!text) throw new Error("Nessun dato ricevuto: il dispositivo ha smesso di condividere?");
  return text;
}
