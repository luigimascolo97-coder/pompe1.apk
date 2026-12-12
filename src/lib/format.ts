import { privacyOn } from "@/src/lib/lab";
// Formattazione italiano: Euro, date, etichette di dominio.

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const MESI_BREVI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

// importi nelle schermate: nascosti con la Modalità Privacy del Lab (messaggi e documenti usano eurRaw)
export function eur(n: number | null | undefined): string {
  return privacyOn() ? "•••• €" : eurRaw(n);
}
export function eurRaw(n: number | null | undefined): string {
  const value = typeof n === "number" && isFinite(n) ? n : 0;
  try {
    return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
  } catch {
    return `€ ${value.toFixed(2).replace(".", ",")}`;
  }
}

export function eurCompact(n: number): string {
  if (Math.abs(n) >= 1000) {
    const k = n / 1000;
    return `€ ${k.toFixed(k >= 10 ? 0 : 1).replace(".", ",")}k`;
  }
  return `€ ${Math.round(n)}`;
}

// Accetta input italiano: "1.234,56", "1234,56", "1234.56", "1234"
export function parseImporto(s: string): number {
  if (!s) return 0;
  let clean = s.replace(/[^0-9.,-]/g, "");
  if (clean.includes(",") && clean.includes(".")) {
    clean = clean.replace(/\./g, "").replace(",", ".");
  } else if (clean.includes(",")) {
    clean = clean.replace(",", ".");
  }
  const v = parseFloat(clean);
  return isFinite(v) ? v : NaN;
}

export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDaysStr(s: string, days: number): string {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isValidDateStr(s: string | null | undefined): boolean {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !!parseD(s);
}

// Giorni rimasti fino alla data (negativo = scaduta)
export function daysUntil(d: string | null | undefined): number | null {
  if (!d || !isValidDateStr(d)) return null;
  const due = new Date(`${d.slice(0, 10)}T00:00:00`);
  const today = new Date(`${todayStr()}T00:00:00`);
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

export type ToneName = "error" | "warning" | "info";

export function giorniTone(giorni: number | null): ToneName | null {
  if (giorni === null) return null;
  if (giorni < 0) return "error";
  if (giorni <= 15) return "warning";
  return "info";
}

function parseD(s: string): Date | null {
  const d = new Date(`${s}T00:00:00`);
  return isNaN(d.getTime()) ? null : d;
}

// "2026-12-08" → "08 dic 2026"
export function fmtDate(s: string | null | undefined): string {
  if (!s) return "—";
  const d = parseD(s.slice(0, 10));
  if (!d) return s;
  return `${String(d.getDate()).padStart(2, "0")} ${MESI_BREVI[d.getMonth()]} ${d.getFullYear()}`;
}

export function giorniLabel(giorni: number): string {
  if (giorni === 0) return "Oggi";
  if (giorni === 1) return "Domani";
  if (giorni > 1) return `Tra ${giorni} giorni`;
  if (giorni === -1) return "Ieri";
  return `Scaduto da ${Math.abs(giorni)} giorni`;
}

export function initials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const JOB_STATUS_LABELS: Record<string, string> = {
  da_fare: "Da fare",
  in_corso: "In corso",
  in_sospeso: "In sospeso",
  collaudo: "Collaudo",
  completato: "Completato",
  consegnato: "Consegnato",
};

export const WORK_TYPE_LABELS: Record<string, string> = {
  pompa: "Pompa",
  iniettori: "Iniettori",
  iniettore_pompa: "Iniettore-pompa",
  turbo: "Turbo",
  manutenzione: "Manutenzione",
  esterno: "Esterno (campo)",
  altro: "Altro",
};

export const PRIORITY_LABELS: Record<string, string> = {
  bassa: "Bassa",
  normale: "Media",
  alta: "Alta",
  urgente: "Urgente",
};

export const CATEGORY_LABELS: Record<string, string> = {
  pompe: "Pompe",
  pompette: "Pompette",
  iniettori: "Iniettori",
  polverizzatori: "Polverizzatori",
  testine: "Testine",
  dischi_camme: "Dischi a camme",
  pistoni_anticipo: "Pistoni anticipo dinamico",
  filtri: "Filtri",
  ricambi: "Ricambi",
};

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  pagata: "Pagata",
  in_attesa: "In attesa",
  scaduta: "Scaduta",
};

export const PAY_METHOD_LABELS: Record<string, string> = {
  contanti: "Contanti",
  bonifico: "Bonifico",
  carta: "Carta",
  assegno: "Assegno",
  altro: "Altro",
};

export const RENEWAL_LABELS: Record<string, string> = {
  assicurazione: "Assicurazione",
  bollo: "Bollo",
  revisione: "Revisione",
  manutenzione: "Manutenzione",
};
