// Lab: impostazioni avanzate salvate sul telefono (chiave lab_settings_v1, inclusa nel backup JSON; profili in lab_profiles_v1).
// Le voci "p_*" sono lo specchio di preferenze storiche dell'app (vibrazione, voce, soglia scorte…): cambiarle qui cambia quelle.
import { useSyncExternalStore } from "react";

import { getPrefs, setPrefs, type Prefs } from "@/src/lib/prefs";
import { storage } from "@/src/utils/storage";

export const LAB_KEY = "lab_settings_v1";
export const LAB_PROFILES_KEY = "lab_profiles_v1";

type V = string | number | boolean;
// st: "soon" = scelta salvata ma non ancora collegata al comportamento dell'app · "lock" = sempre attivo, non disattivabile
export interface LabDef { k: string; sec: number; label: string; def: V; opts?: [V, string][]; st?: "soon" | "lock"; hint?: string }

export const LAB_SECTIONS = ["Interfaccia, temi e grafica", "Home, navigazione e anni", "Magazzino, furgoni e prezzi", "Lavori, incassi e clienti", "Diesel AI, EOBD e tecnica", "Contabilità, servizi e backup"];
const DAYS = (l: number[]): [V, string][] => l.map((d) => [d, `${d} gg`]);

export const LAB_DEFS: LabDef[] = [
  // 1 · interfaccia
  { k: "theme", sec: 0, label: "Tema", def: "aruba", opts: [["aruba", "Aruba Dark"], ["carbonio", "Carbonio & Ambra"], ["oled", "OLED Nero Assoluto"], ["contrasto", "Notturno Alto Contrasto"], ["giorno", "Officina Giorno Chiaro"], ["verde", "Verde Diagnostica"], ["blu", "Blu Notte"]] },
  { k: "accent", sec: 0, label: "Colore d'accento", def: "", opts: [["", "Del tema"], ["#F59E0B", "Arancione Officina"], ["#FFCD11", "Giallo Caterpillar"], ["#EF4444", "Rosso Iniezione"], ["#22C55E", "Verde Bosch"], ["#38BDF8", "Azzurro EOBD"], ["#A78BFA", "Viola Lab"], ["#F1F5F9", "Bianco Ghiaccio"]] },
  { k: "radius", sec: 0, label: "Raggio bordi delle schede", def: -1, opts: [[-1, "Del tema"], [0, "0"], [4, "4"], [8, "8"], [12, "12"], [16, "16"], [20, "20"], [24, "24"]] },
  { k: "border", sec: 0, label: "Spessore e contrasto dei contorni", def: "sottile", opts: [["nessuno", "Nessun bordo"], ["sottile", "Sottile"], ["marcato", "Marcato"], ["neon", "Neon"]] },
  { k: "density", sec: 0, label: "Densità interfaccia", def: "normale", opts: [["compatta", "Ultra-compatta"], ["normale", "Normale"], ["ariosa", "Ariosa"]], st: "soon" },
  { k: "textScale", sec: 0, label: "Dimensione testo", def: 100, opts: [[85, "85%"], [95, "95%"], [100, "100%"], [110, "110%"], [125, "125%"]] },
  { k: "intro", sec: 0, label: "Animazione iniziale all'avvio", def: true },
  { k: "introSpeed", sec: 0, label: "Velocità animazione iniziale", def: "normale", opts: [["rapida", "Rapida"], ["normale", "Normale"]] },
  { k: "introBrand", sec: 0, label: "Animazione: mostra nome e logo officina", def: true },
  { k: "p_haptics", sec: 0, label: "Vibrazione sui tocchi importanti", def: true },
  { k: "privacy", sec: 0, label: "Modalità Privacy: nascondi gli importi €", def: false, hint: "Importi mostrati come •••• finché non tocchi l'occhio in Home" },
  { k: "drawerBig", sec: 0, label: "Icone grandi nel menu laterale", def: false },
  { k: "drawerNoBadges", sec: 0, label: "Nascondi i numeri nel menu laterale", def: false },
  { k: "drawerSearch", sec: 0, label: "Ricerca sempre aperta nel menu laterale", def: true },
  { k: "confirmUnsaved", sec: 0, label: "Conferma prima di chiudere con modifiche non salvate", def: false, st: "soon" },
  { k: "keepAwake", sec: 0, label: "Schermo sempre acceso in Diesel AI, EOBD e Tarature", def: false },
  // 2 · home e anni
  { k: "start", sec: 1, label: "Schermata iniziale", def: "home", opts: [["home", "Home"], ["lavori", "Lavori"], ["officina", "Magazzino Officina"], ["furgone", "Magazzino Furgone"], ["ai", "Diesel AI"], ["eobd", "EOBD"], ["drawer", "Menu aperto"]] },
  { k: "yearAuto", sec: 1, label: "Anno automatico dall'orologio del telefono", def: true },
  { k: "yearLock", sec: 1, label: "Anno bloccato (se l'automatico è spento)", def: new Date().getFullYear(), opts: Array.from({ length: 6 }, (_, i) => [new Date().getFullYear() - 2 + i, String(new Date().getFullYear() - 2 + i)] as [V, string]) },
  { k: "yearExtra", sec: 1, label: "Anni futuri mostrati", def: 1, opts: [[1, "+1"], [2, "+2"], [3, "+3"]] },
  { k: "homeCash", sec: 1, label: "Riepilogo Cassa e Incassi in Home", def: true },
  { k: "homeCheckOnlyIssues", sec: 1, label: "Controllo archivio in Home solo con segnalazioni", def: false },
  { k: "fab", sec: 1, label: "Tasto rapido + in basso a destra", def: false },
  { k: "fabAction", sec: 1, label: "Azione del tasto +", def: "lavoro", opts: [["lavoro", "Nuovo lavoro"], ["magazzino", "Carico/Scarico magazzino"], ["ai", "Chiedi a Diesel AI"], ["eobd", "Ricerca codice EOBD"], ["incasso", "Registra incasso"]] },
  // 3 · magazzino
  { k: "priceCi", sec: 2, label: "Prezzi IVA inclusa (ci) in Officina", def: true, st: "soon" },
  { k: "priceCiNet", sec: 2, label: "Mostra sotto anche l'imponibile", def: false, st: "soon" },
  { k: "pricePlusVat", sec: 2, label: "Prezzi +iva sul Furgone aziendale", def: true, st: "soon" },
  { k: "pricePlusVatGross", sec: 2, label: "Mostra sotto anche il totale ivato", def: false, st: "soon" },
  { k: "p_minStock", sec: 2, label: "Soglia predefinita scorte basse", def: 0, opts: [[0, "Nessuna"], [1, "1"], [2, "2"], [3, "3"], [5, "5"]] },
  { k: "lastPieceAlert", sec: 2, label: "Avviso quando scarichi l'ultimo pezzo", def: true, st: "soon" },
  { k: "suggestEquiv", sec: 2, label: "Suggerisci equivalenti per un pezzo esaurito nel Lavoro", def: true },
  { k: "thumbs", sec: 2, label: "Foto miniatura nelle liste Magazzino", def: true },
  { k: "noCodeMark", sec: 2, label: "Evidenzia articoli senza codice costruttore", def: false, st: "soon" },
  { k: "sort", sec: 2, label: "Ordinamento predefinito Magazzino", def: "nessuno", opts: [["nessuno", "Alfabetico"], ["recenti", "Più recenti"], ["usati", "Più usati"], ["prezzo_su", "Prezzo crescente"], ["prezzo_giu", "Prezzo decrescente"], ["qta_su", "Giacenza crescente"]] },
  { k: "defaultVan", sec: 2, label: "Furgone predefinito per → Furgone", def: "", st: "soon" },
  { k: "confirmTransfer", sec: 2, label: "Chiedi la quantità nel trasferimento rapido", def: true, st: "soon" },
  { k: "blockPersonal", sec: 2, label: "Veicoli personali esclusi dal Magazzino", def: true, st: "lock" },
  // 4 · lavori
  { k: "jobsCalendar", sec: 3, label: "Calendario in cima ai Lavori", def: "chiuso", opts: [["aperto", "Aperto"], ["chiuso", "A fisarmonica"], ["nascosto", "Nascosto"]], st: "soon" },
  { k: "jobPriority", sec: 3, label: "Priorità dei nuovi lavori", def: "normale", opts: [["normale", "Normale"], ["alta", "Alta"], ["urgente", "Urgente"], ["bassa", "Bassa"]] },
  { k: "jobInvoice", sec: 3, label: "Fatturazione dei nuovi lavori", def: "chiedi", opts: [["si", "Da fatturare"], ["no", "Non da fatturare"], ["chiedi", "Chiedi ogni volta"]] },
  { k: "payMethod", sec: 3, label: "Modalità di incasso predefinita", def: "contanti", opts: [["contanti", "Contanti"], ["pos", "POS / Carta"], ["bonifico", "Bonifico"], ["assegno", "Assegno"]] },
  { k: "payToCash", sec: 3, label: "Registra in Cassa gli incassi in contanti dei Lavori", def: true },
  { k: "confirmFull", sec: 3, label: "Conferma prima del saldo al 100%", def: false },
  { k: "jobMargin", sec: 3, label: "Margine stimato ricambi nella scheda Lavoro", def: false, st: "soon" },
  { k: "staleJobs", sec: 3, label: "Evidenzia i lavori fermi", def: false, st: "soon" },
  { k: "staleDays", sec: 3, label: "Fermi da più di", def: 15, opts: DAYS([7, 15, 30, 60]), st: "soon" },
  { k: "strictBills", sec: 3, label: "Regole rigide bollette (Recharge, Convergenza, Aquino)", def: true, st: "lock" },
  // 5 · AI
  { k: "aiStyle", sec: 4, label: "Stile risposta Diesel AI / EOBD", def: "rapida", opts: [["rapida", "Officina Rapida"], ["tecnico", "Tecnico Approfondito"], ["studio", "Didattico / Studio"]] },
  { k: "smartCodes", sec: 4, label: "Confronto codici ignorando marca, spazi e trattini", def: true, st: "lock" },
  { k: "protectNames", sec: 4, label: "Proteggi le descrizioni personalizzate in magazzino", def: true, st: "lock" },
  { k: "photoQuality", sec: 4, label: "Qualità foto inviate a Diesel AI", def: 0.5, opts: [[0.3, "Leggera"], [0.5, "Bilanciata"], [0.8, "Alta definizione"]] },
  { k: "maxPhotos", sec: 4, label: "Foto massime per invio", def: 5, opts: [[1, "1"], [2, "2"], [3, "3"], [4, "4"], [5, "5"]] },
  { k: "cleanPreviews", sec: 4, label: "Pulizia anteprime pesanti dopo l'invio", def: true, st: "lock" },
  { k: "chatJump", sec: 4, label: "Tasto 'Torna all'ultimo messaggio' in chat", def: true },
  { k: "chatScrub", sec: 4, label: "Cursore laterale di scorrimento in chat", def: true },
  { k: "p_aiVoice", sec: 4, label: "Lettura ad alta voce automatica delle risposte", def: false },
  { k: "eobdArchive", sec: 4, label: "Archivio veicoli in EOBD", def: "auto", opts: [["auto", "Auto"], ["trattori", "Trattori"], ["chiedi", "Chiedi ogni volta"]], st: "soon" },
  { k: "eobdToFaults", sec: 4, label: "Salva in Guasti e soluzioni le diagnosi EOBD risolte", def: false, st: "soon" },
  // 6 · contabilità e backup
  { k: "arubaOnly", sec: 5, label: "Solo importazione Aruba (nessuna fattura interna)", def: true, st: "lock" },
  { k: "noticeDays", sec: 5, label: "Giorni di preavviso in Controllo archivio", def: 30, opts: DAYS([3, 7, 15, 30]), st: "soon" },
  { k: "backupReminder", sec: 5, label: "Promemoria backup JSON", def: 0, opts: [[0, "Spento"], [3, "Ogni 3 gg"], [7, "Ogni 7 gg"], [15, "Ogni 15 gg"]], st: "soon" },
  { k: "backupPhotos", sec: 5, label: "Foto e allegati nell'export JSON di default", def: true },
  { k: "backupAi", sec: 5, label: "Cronologia Diesel AI nell'export JSON", def: true },
];

const DEFAULTS: Record<string, V> = Object.fromEntries(LAB_DEFS.map((d) => [d.k, d.def]));
const mirrored = (k: string) => (k.startsWith("p_") ? (k.slice(2) as keyof Prefs) : null);
let state: Record<string, V> = { ...DEFAULTS };
const listeners = new Set<() => void>();
let ready: () => void = () => {};
export const labReady = new Promise<void>((r) => (ready = r)); // prima lettura completata
let revealed = false; // Privacy: importi mostrati per questa sessione
export const privacyOn = () => !!state.privacy && !revealed;
export const toggleReveal = () => {
  revealed = !revealed;
  state = { ...state };
  emit();
};
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const clean = (v: Record<string, V> | null) => Object.fromEntries(Object.entries(v ?? {}).filter(([k, x]) => k in DEFAULTS && typeof x === typeof DEFAULTS[k] && LAB_DEFS.find((d) => d.k === k)?.st !== "lock"));
// sync=true (dopo un ripristino da file o un profilo): le voci specchio vengono riportate nelle preferenze dell'app
export async function loadLab(sync = false) {
  const saved = (await storage.getItem(LAB_KEY, null as never)) as Record<string, V> | null;
  state = { ...DEFAULTS, ...clean(saved) };
  const push: Record<string, V> = {};
  for (const k of Object.keys(DEFAULTS)) {
    const p = mirrored(k);
    if (!p) continue;
    if (sync && saved && k in saved) push[p] = state[k];
    else state[k] = getPrefs()[p] as V; // la preferenza storica è la fonte
  }
  if (Object.keys(push).length) await setPrefs(push as Partial<Prefs>);
  emit();
  ready();
}
export const lab = <T extends V = V>(k: string) => state[k] as T;
export const getLab = () => state;
export const useLab = () => useSyncExternalStore(subscribe, getLab, getLab);
export async function setLab(patch: Record<string, V>) {
  state = { ...state, ...clean(patch) };
  emit();
  const push = Object.fromEntries(Object.entries(patch).filter(([k]) => mirrored(k)).map(([k, v]) => [mirrored(k), v]));
  if (patch.theme === "aruba") (push as Record<string, V>).theme = "dark"; // Aruba Dark = tema scuro classico
  if (Object.keys(push).length) await setPrefs(push as Partial<Prefs>);
  await storage.setItem(LAB_KEY, state as never);
}
export const resetLab = () => setLab({ ...DEFAULTS });

// profili: fino a 3 preset con nome
export interface LabProfile { name: string; values: Record<string, V> }
export const listProfiles = async () => ((await storage.getItem(LAB_PROFILES_KEY, null as never)) as (LabProfile | null)[] | null) ?? [null, null, null];
export async function saveProfile(slot: number, name: string) {
  const all = await listProfiles();
  all[slot] = { name: name.trim() || `Profilo ${slot + 1}`, values: { ...state } };
  await storage.setItem(LAB_PROFILES_KEY, all as never);
}
export const exportConfig = () => JSON.stringify({ app: "dieseltech-lab", version: 1, values: state });
export async function importConfig(text: string) {
  let d: { app?: string; values?: Record<string, V> };
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error("Testo non valido: incolla la configurazione esportata");
  }
  if (d.app !== "dieseltech-lab" || !d.values) throw new Error("Non è una configurazione del Lab");
  await setLab(d.values);
}

// stile di risposta aggiunto alle istruzioni di Diesel AI ed EOBD
export function aiStyleNote() {
  const s = state.aiStyle;
  return s === "tecnico" ? " STILE: tecnico approfondito, spiega passo-passo pompa, iniettori, pressioni e sensori coinvolti." : s === "studio" ? " STILE: didattico, collega anche la teoria di pompe e iniettori e le tarature storiche utili per studiare il caso." : " STILE: officina rapida, elenco puntato secco: causa probabile, controlli da fare, valori di riferimento.";
}
