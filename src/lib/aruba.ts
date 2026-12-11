// Importazione fatture da Aruba Fatturazione Elettronica: XML FatturaPA (anche .p7m), CSV, archivi ZIP annuali e PDF (via Gemini).
// Elaborazione locale a blocchi; separa emesse (entrate) e ricevute (uscite); anti-doppioni numero + data + controparte.
import * as FS from "expo-file-system/legacy";
import { Platform } from "react-native";

import { api } from "@/src/lib/api";
import { classify, docKey, NO_WAREHOUSE, normKey, type Category } from "@/src/lib/finance";
import { base64ToBytes, isZip, unzip, utf8 } from "@/src/lib/unzip";
import { fileBase64, geminiGenerate } from "@/src/lib/gemini";

export interface ArubaLine { name: string; code: string; qty: number; price: number }
export interface ArubaDoc {
  id: string;
  file: string;
  kind: "emessa" | "ricevuta" | "?";
  number: string;
  date: string;
  due: string;
  party: string;
  partyVat: string;
  total: number;
  vat: number;
  lines: ArubaLine[];
  category: Category;
  key: string;
  dup: boolean;
  loadParts: boolean; // carica le righe nel Magazzino Officina (solo ricambi/ferramenta)
}

type Rec = Record<string, unknown>;
const rid = () => Math.random().toString(36).slice(2, 10);
const num = (v: unknown) => Number(String(v ?? "").replace(/\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0;
const xn = (v: string) => Number(v) || 0; // numeri XML: punto decimale
const pick = (xml: string, tag: string) => xml.match(new RegExp(`<(?:\\w+:)?${tag}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`))?.[1]?.trim() ?? "";
const all = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, "g"))].map((m) => m[1]);
const unesc = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

function partyOf(block: string) {
  const name = pick(block, "Denominazione") || [pick(block, "Nome"), pick(block, "Cognome")].filter(Boolean).join(" ");
  const vat = pick(pick(block, "IdFiscaleIVA"), "IdCodice") || pick(block, "CodiceFiscale");
  return { name: unesc(name), vat };
}

// .xml o .xml.p7m (il file firmato contiene l'XML in chiaro)
export function parseFatturaPA(text: string, file: string, myVat: string): ArubaDoc[] {
  const start = text.search(/<(\w+:)?FatturaElettronica[\s>]/);
  if (start < 0) return [];
  const end = text.search(/<\/(\w+:)?FatturaElettronica>/);
  const xml = text.slice(start, end > 0 ? end : undefined);
  const ced = partyOf(pick(xml, "CedentePrestatore"));
  const ces = partyOf(pick(xml, "CessionarioCommittente"));
  const me = normKey(myVat);
  const kind: ArubaDoc["kind"] = me && normKey(ced.vat).endsWith(me) ? "emessa" : me && normKey(ces.vat).endsWith(me) ? "ricevuta" : "?";
  return all(xml, "FatturaElettronicaBody").map((body) => {
    const gen = pick(body, "DatiGeneraliDocumento");
    const credit = /TD04/.test(pick(gen, "TipoDocumento")) ? -1 : 1;
    const lines: ArubaLine[] = all(body, "DettaglioLinee").map((l) => ({
      name: unesc(pick(l, "Descrizione")).slice(0, 120), code: pick(pick(l, "CodiceArticolo"), "CodiceValore"),
      qty: xn(pick(l, "Quantita")) || 1, price: xn(pick(l, "PrezzoUnitario")),
    }));
    const riep = all(body, "DatiRiepilogo");
    const imponibile = riep.reduce((a, r) => a + xn(pick(r, "ImponibileImporto")), 0);
    const vat = riep.reduce((a, r) => a + xn(pick(r, "Imposta")), 0);
    const total = xn(pick(gen, "ImportoTotaleDocumento")) || imponibile + vat;
    const other = kind === "emessa" ? ces : ced;
    const party = kind === "?" ? ced.name : other.name;
    return finalize({ file, kind, number: pick(gen, "Numero"), date: pick(gen, "Data"), due: pick(body, "DataScadenzaPagamento"), party, partyVat: kind === "?" ? ced.vat : other.vat, total: credit * total, vat: credit * vat, lines });
  });
}

function finalize(d: Omit<ArubaDoc, "id" | "category" | "key" | "dup" | "loadParts">): ArubaDoc {
  const category = d.kind === "emessa" ? "Altre Spese Officina" : classify(d.party, d.lines);
  return { ...d, id: rid(), category, key: docKey(d.number, d.date, d.partyVat || d.party), dup: false, loadParts: d.kind === "ricevuta" && category === "Ricambi & Ferramenta" && d.lines.some((l) => l.qty > 0) };
}

// CSV esportato da Aruba: intestazioni riconosciute per nome, separatore ; o ,
export function parseCsv(text: string, file: string): ArubaDoc[] {
  const rows = text.split(/\r?\n/).filter((r) => r.trim());
  if (rows.length < 2) return [];
  const sep = (rows[0].match(/;/g)?.length ?? 0) >= (rows[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const split = (r: string) => r.split(new RegExp(`${sep}(?=(?:[^"]*"[^"]*")*[^"]*$)`)).map((c) => c.replace(/^"|"$/g, "").trim());
  const head = split(rows[0]).map((h) => h.toLowerCase());
  const col = (re: RegExp) => head.findIndex((h) => re.test(h));
  const c = { num: col(/numero/), date: col(/^data( doc| fattura| emissione)?$|data documento|data fattura/), party: col(/cliente|fornitore|denominazione|cedente|cessionario|controparte|ragione/), total: col(/totale/), vat: col(/imposta|^iva/), due: col(/scadenza/), dir: col(/tipo|direzione|emess|ricev|ciclo/) };
  const fileKind: ArubaDoc["kind"] = /emess|attiv|vendit/i.test(file) ? "emessa" : /ricev|passiv|acquist/i.test(file) ? "ricevuta" : "?";
  return rows.slice(1).map(split).filter((r) => r[c.num] || r[c.total]).map((r) => {
    const dir = c.dir >= 0 ? r[c.dir] : "";
    const kind: ArubaDoc["kind"] = /emess|attiv|vendit/i.test(dir) ? "emessa" : /ricev|passiv|acquist/i.test(dir) ? "ricevuta" : fileKind;
    const date = itDate(r[c.date] ?? "");
    return finalize({ file, kind, number: r[c.num] ?? "", date, due: itDate(c.due >= 0 ? r[c.due] : ""), party: r[c.party] ?? "", partyVat: "", total: num(r[c.total]), vat: c.vat >= 0 ? num(r[c.vat]) : 0, lines: [] });
  });
}
const itDate = (s: string) => {
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : s.slice(0, 10);
};

// PDF di cortesia Aruba: letto da Gemini (serve internet)
async function parsePdf(uri: string, file: string, myVat: string): Promise<ArubaDoc[]> {
  const prompt = `Questo è un PDF di fattura elettronica (Aruba). La Partita IVA dell'officina è "${myVat || "sconosciuta"}". Rispondi SOLO con JSON:
{"direzione":"emessa|ricevuta|?","numero":"","data":"AAAA-MM-GG","scadenza":"AAAA-MM-GG","controparte":"","piva_controparte":"","totale":0,"iva":0,"righe":[{"descrizione":"","codice":"","quantita":0,"prezzo":0}]}`;
  const raw = await geminiGenerate([{ role: "user", parts: [{ inline_data: { mime_type: "application/pdf", data: await fileBase64(uri) } }, { text: prompt }] }], "Estrai dati da fatture italiane. Solo JSON valido.");
  const j = JSON.parse(raw.replace(/^[\s\S]*?\{/, "{").replace(/\}[^}]*$/, "}")) as Rec;
  const dir = String(j.direzione);
  return [finalize({
    file, kind: dir === "emessa" || dir === "ricevuta" ? dir : "?", number: String(j.numero ?? ""), date: String(j.data ?? ""), due: String(j.scadenza ?? ""),
    party: String(j.controparte ?? ""), partyVat: String(j.piva_controparte ?? ""), total: num(j.totale), vat: num(j.iva),
    lines: ((j.righe as Rec[]) ?? []).map((l) => ({ name: String(l.descrizione ?? ""), code: String(l.codice ?? ""), qty: num(l.quantita) || 1, price: num(l.prezzo) })),
  })];
}

async function readBytes(uri: string): Promise<Uint8Array> {
  if (Platform.OS === "web") return new Uint8Array(await (await fetch(uri)).arrayBuffer());
  return base64ToBytes(await FS.readAsStringAsync(uri, { encoding: FS.EncodingType.Base64 }));
}

function parseEntry(name: string, data: Uint8Array, myVat: string): ArubaDoc[] {
  const low = name.toLowerCase();
  if (low.endsWith(".csv")) return parseCsv(utf8(data), name);
  if (low.includes(".xml")) {
    // p7m: l'XML è dentro i byte; latin1 per non rompere la struttura binaria
    const text = low.endsWith(".p7m") ? utf8Safe(data) : utf8(data);
    return parseFatturaPA(text, name, myVat);
  }
  return [];
}
const utf8Safe = (b: Uint8Array) => {
  try {
    return utf8(b);
  } catch {
    let s = "";
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return s;
  }
};

const tick = () => new Promise((r) => setTimeout(r, 0));

// legge i file scelti a blocchi (non blocca l'interfaccia) e restituisce i documenti trovati
export async function readArubaFiles(files: { uri: string; name: string }[], myVat: string, onProgress: (label: string, pct: number) => void): Promise<{ docs: ArubaDoc[]; errors: string[] }> {
  const docs: ArubaDoc[] = [];
  const errors: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    onProgress(`Leggo ${f.name}`, i / files.length);
    await tick();
    try {
      if (f.name.toLowerCase().endsWith(".pdf")) {
        docs.push(...(await parsePdf(f.uri, f.name, myVat)));
        continue;
      }
      const bytes = await readBytes(f.uri);
      if (isZip(bytes)) {
        const entries = await unzip(bytes, async (d, t) => {
          if (d % 20 === 0) {
            onProgress(`${f.name}: ${d}/${t} file`, (i + d / t) / files.length);
            await tick();
          }
        });
        let k = 0;
        for (const e of entries) {
          docs.push(...parseEntry(e.name, e.data, myVat));
          if (++k % 25 === 0) {
            onProgress(`Analizzo ${k}/${entries.length} fatture`, (i + k / entries.length) / files.length);
            await tick();
          }
        }
      } else docs.push(...parseEntry(f.name, bytes, myVat));
    } catch (e) {
      errors.push(`${f.name}: ${e instanceof Error ? e.message : "non leggibile"}`);
    }
  }
  onProgress("Controllo doppioni", 1);
  await markDuplicates(docs);
  return { docs, errors };
}

// doppioni: già in archivio (numero + data + controparte) o ripetuti nello stesso blocco
async function markDuplicates(docs: ArubaDoc[]) {
  const [inv, exp] = await Promise.all([
    api.get<Rec[]>("/api/invoices").catch(() => [] as Rec[]),
    api.get<{ items: Rec[] }>("/api/expenses").catch(() => ({ items: [] as Rec[] })),
  ]);
  const keys = new Set<string>();
  for (const i of inv ?? []) {
    keys.add(String(i.external_key || ""));
    keys.add(docKey(String(i.number ?? ""), String(i.issue_date ?? ""), String(i.customer_name ?? "")));
  }
  for (const e of exp?.items ?? []) {
    keys.add(String(e.external_key || ""));
    if (e.doc_number) keys.add(docKey(String(e.doc_number), String(e.doc_date ?? ""), String(e.supplier ?? "")));
  }
  keys.delete("");
  for (const d of docs) {
    const alt = docKey(d.number, d.date, d.party);
    d.dup = keys.has(d.key) || keys.has(alt);
    keys.add(d.key);
    keys.add(alt);
  }
}

// applica i documenti confermati: emesse → Entrate (fatture), ricevute → Uscite (spese da pagare) + fornitore + carico Officina se ricambi
export async function applyArubaDocs(docs: ArubaDoc[], onProgress: (label: string, pct: number) => void) {
  const res = { entrate: 0, uscite: 0, articoli: 0, errori: 0 };
  const suppliers = new Set(((await api.get<Rec[]>("/api/suppliers").catch(() => [])) ?? []).map((s) => normKey(s.name)));
  for (let i = 0; i < docs.length; i++) {
    const d = docs[i];
    if (i % 10 === 0) {
      onProgress(`Salvo ${i + 1}/${docs.length}`, i / docs.length);
      await tick();
    }
    try {
      if (d.kind === "emessa") {
        await api.post("/api/invoices", { customer_name: d.party, issue_date: d.date || undefined, due_date: d.due || d.date || undefined, amount: Math.abs(d.total), vat: d.vat, number: d.number, source: "aruba", external_key: d.key, notes: `Importata da Aruba (${d.file})` });
        res.entrate++;
        continue;
      }
      await api.post("/api/expenses", {
        category: d.category, title: `${d.party || "Fornitore"}${d.number ? ` n. ${d.number}` : ""}`, amount: Math.abs(d.total), vat: d.vat, due_date: d.due || d.date || new Date().toISOString().slice(0, 10),
        supplier: d.party.slice(0, 80), doc_number: d.number, doc_date: d.date, external_key: d.key, paid: false, recurrence: "none", notes: `Importata da Aruba (${d.file})`,
      });
      res.uscite++;
      if (d.party && !suppliers.has(normKey(d.party))) {
        await api.post("/api/suppliers", { name: d.party.slice(0, 80), notes: d.category }).catch(() => null);
        suppliers.add(normKey(d.party));
      }
      // bollette, utenze e consulenze non diventano MAI articoli di magazzino
      if (d.loadParts && !NO_WAREHOUSE.includes(d.category)) {
        const rows = d.lines.filter((l) => l.qty > 0 && l.price >= 0).map((l) => ({ name: l.name, code: l.code, quantity: l.qty, net_price: l.price }));
        if (rows.length) {
          await api.post("/api/parts/scan/apply", { supplier: d.party, doc_number: d.number, doc_date: d.date, rows, warehouse: "officina", vehicle_id: null });
          res.articoli += rows.length;
        }
      }
    } catch {
      res.errori++;
    }
  }
  onProgress("Fatto", 1);
  return res;
}
