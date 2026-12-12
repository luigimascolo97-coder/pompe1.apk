// Diesel AI operativo: Gemini legge i dati del telefono e PROPONE operazioni (articoli, prezzi, fornitori, lavori, mezzi, rifornimenti).
// Niente viene scritto da solo: ogni proposta compare in anteprima e si applica solo con "Conferma" (tramite la stessa API locale dell'app).

import { api } from "@/src/lib/api";
import { officinaMatch } from "@/src/local/warehouse";
import { syncFaultMemory } from "@/src/local/faults";
import { myTractors, upsertTractor } from "@/src/local/tractors";
import { saveTech, techIndexForAi, TECH_CATEGORIES } from "@/src/local/techdocs";
import { COMPARE_CATEGORIES, compareForAi, saveCompare } from "@/src/local/compare";
import { CATEGORIES, classify, NO_WAREHOUSE, type Category } from "@/src/lib/finance";

export interface AiAction {
  id: string;
  type: string;
  summary: string;
  data: Record<string, unknown>;
}

type Rec = Record<string, unknown>;
const eur = (n: unknown) => `${(Number(n) || 0).toFixed(2).replace(".", ",")} €`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const rid = () => Math.random().toString(36).slice(2, 10);
const s = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
  return isFinite(n) ? n : 0;
};

async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await Promise.race([p, new Promise<T>((ok) => setTimeout(() => ok(fallback), 6000))]);
  } catch {
    return fallback;
  }
}

// --- dati del telefono passati a Gemini (compatti) ---
export async function buildDataContext(question = ""): Promise<string> {
  const year = new Date().getFullYear();
  const [parts, suppliers, vehicles, jobs, customers, costs, expenses, invoices, faults, tractors] = await Promise.all([
    safe(api.get<Rec[]>("/api/parts?warehouse=officina"), []),
    safe(api.get<Rec[]>("/api/suppliers"), []),
    safe(api.get<Rec[]>("/api/vehicles"), []),
    safe(api.get<Rec[]>("/api/jobs"), []),
    safe(api.get<Rec[]>("/api/customers"), []),
    safe(api.get<{ vehicles?: Rec[] }>(`/api/vehicles/costs?year=${year}`), {} as { vehicles?: Rec[] }),
    safe(api.get<{ items?: Rec[] }>("/api/expenses"), {} as { items?: Rec[] }),
    safe(api.get<Rec[]>("/api/invoices"), []),
    safe(syncFaultMemory(), []),
    safe(myTractors(), []),
  ]);
  const tech = await safe(techIndexForAi(), [] as Record<string, unknown>[]);
  // archivio comparazioni: per primo, così non viene mai tagliato; in testa le schede che citano i codici della domanda
  const compare = await safe(compareForAi(question), { schede_totali: 0, schede_riportate: 0, schede: [] as Record<string, unknown>[] });
  const ctx = {
    archivio_comparazioni: compare,
    magazzino_officina: (Array.isArray(parts) ? parts : []).slice(0, 400).map((p) => ({ id: p.id, nome: p.name, codice: p.code, qta: p.quantity, acquisto: p.purchase_price, vendita: p.sale_price, fornitore: p.supplier, min: p.min_stock })),
    fornitori: (Array.isArray(suppliers) ? suppliers : []).slice(0, 100).map((x) => ({ nome: x.name, tel: x.phone })),
    mezzi_flotta_furgoni: (Array.isArray(vehicles) ? vehicles : []).slice(0, 50).map((v) => ({ id: v.id, nome: v.name, targa: v.plate, marca: v.brand, modello: v.model, km: v.km, note: s(v.notes).slice(0, 200) })),
    archivio_tecnico_tarature_e_teoria: tech,
    lavori: (Array.isArray(jobs) ? jobs : []).slice(0, 80).map((j) => ({ id: j.id, cliente: j.customer_name, mezzo: j.vehicle, targa: j.plate, descrizione: s(j.description).slice(0, 120), stato: j.status, priorita: j.priority, prezzo: j.price, data: j.scheduled_date })),
    guasti_e_soluzioni: (faults ?? []).slice(0, 80).map((f) => ({ mezzo: f.vehicle, targa: f.plate, pompa: f.pump_code, difetto: f.fault.slice(0, 200), codici: f.error_codes, soluzione: f.solution.slice(0, 200), data: f.date })),
    archivio_mezzi_trattori: (tractors ?? []).filter((t) => !t.seed).slice(0, 80).map((t) => ({ nome: t.name, targa: t.plate, pompa: t.pump })),
    fatture_emesse: (Array.isArray(invoices) ? invoices : []).slice(0, 80).map((i) => ({ id: i.id, numero: i.number, cliente: i.customer_name, data: i.issue_date, scadenza: i.due_date, importo: i.amount, incassato: i.paid_amount, stato: i.status })),
    costi_mezzi_anno: (costs?.vehicles ?? []).map((v) => ({ mezzo: v.name, totale: v.total, gasolio: v.fuel_total, litri: v.liters, km: v.km_driven,
      voci: ((v.items as Rec[]) ?? []).slice(0, 60).map((i) => ({ data: i.date, tipo: i.kind, importo: i.amount, litri: i.liters, km: i.km })) })),
    spese_e_fatture_ricevute: (expenses?.items ?? []).slice(0, 100).map((e) => ({ id: e.id, scadenza: e.due_date, titolo: e.title, fornitore: e.supplier, categoria: e.category, importo: e.amount, pagata: e.paid })),
    clienti: (Array.isArray(customers) ? customers : []).slice(0, 150).map((c) => ({ id: c.id, nome: c.name, tel: c.phone })),
  };
  return JSON.stringify(ctx).slice(0, 60000);
}

export const ACTIONS_PROMPT = `
Hai accesso in lettura ai dati dell'officina salvati sul telefono (JSON qui sotto). Puoi analizzarli, fare riepiloghi e controlli di coerenza
(scorte sotto il minimo, prezzi di vendita più bassi dell'acquisto, codici doppi, lavori senza prezzo, ecc.) e analizzare spese,
rifornimenti e costi dei mezzi (andamento, consumi €/km e €/litro, voci anomale). Puoi proporre aggiornamenti multipli in un'unica risposta.
Sei il regista dell'app: puoi proporre operazioni su Lavori, Magazzino Officina, Furgone, Clienti, Gasolio/Flotta, Entrate e Uscite.
FOTO CON MESSAGGI GENERICI ("guarda questa foto", "vedi questo" o nessun testo): riconosci il tipo di documento/scatto d'officina
(bolletta/utenza, commercialista, fattura/DDT ricambi o ferramenta, fattura emessa (va importata da Aruba, non registrata da te), scontrino rifornimento, intervento su mezzo/trattore come Fiat 70-66) e proponi la destinazione giusta.
REGOLE FERREE: Recharge (energia elettrica), Convergenza SpA (telefono e internet), Dott. Carmine Aquino (commercialista) e ogni bolletta/utenza/consulenza
NON diventano MAI articoli di magazzino (niente materia energia, oneri, accise, quota fissa, onorari): usa "nuova_spesa" con categoria, numero, data, scadenza, totale e IVA.
Ricambisti e ferramenta con materiale tecnico: righe in "articoli" (carico Magazzino Officina) e il sistema registra anche l'uscita "Ricambi & Ferramenta".
SE L'IMMAGINE È AMBIGUA, poco leggibile o con più destinazioni possibili, NON indovinare e NON proporre azioni: fai UNA domanda breve e metti nel blocco
"scelte": ["Carico Magazzino Officina","Spesa / Fattura da pagare","Entrata / Fattura emessa","Mezzo / Flotta"] (o le scelte pertinenti, max 5).
TEORIA E TARATURE: per domande su pompe, iniettori e tarature usa "archivio_tecnico_tarature_e_teoria" e "guasti_e_soluzioni"; cita la scheda usata
e dì chiaramente "non è presente nei file caricati" quando un dato non c'è (puoi aggiungere conoscenza generale, separandola).
Foto di vecchie slide di taratura o pagine tecniche: proponi "nuova_scheda_tecnica"; tra le scelte rapide usa anche "Taratura storica / Teoria".
COMPARAZIONI: per domande su codici, corrispondenze, equivalenze o applicazioni (pompanti, iniettori, polverizzatori, pompe, valvole) consulta PRIMA "archivio_comparazioni"
e rispondi con quei dati dicendo "dall'archivio comparazioni" (codice, equivalenti, applicazioni, note, fonte). Se il codice o la corrispondenza richiesta NON è tra le schede
scrivi chiaramente "non è presente nell'archivio comparazioni" e NON inventare equivalenti né applicazioni: un'eventuale indicazione generale va separata e segnata come "non verificata, da controllare".
Se "schede_riportate" è minore di "schede_totali" e non trovi il codice, dì che l'archivio è più ampio e invita a cercarlo nella sezione Comparazioni.
Foto o testo di una tabella di comparazione: proponi una "nuova_comparazione" per ogni riga leggibile (non completare a memoria i codici che non si leggono).
GUASTI: se l'utente chiede di un difetto, codice centralina o mezzo, cerca prima in "guasti_e_soluzioni" e cita i casi già risolti (mezzo, difetto, soluzione).
Quando leggi una fattura, un DDT, una nota o un testo con articoli, oppure quando l'utente ti chiede di aggiungere/modificare dati,
NON dire mai che hai salvato qualcosa: tu proponi soltanto, l'utente conferma con un tasto. Aggiungi alla FINE della risposta un unico blocco:
\`\`\`azioni
{"documento":{"fornitore":"","numero":"","data":"AAAA-MM-GG","scadenza":"AAAA-MM-GG","totale":0,"iva":0},
 "scelte":[],
 "articoli":[{"nome":"","codice":"","quantita":0,"prezzo_unitario":0}],
 "azioni":[{"tipo":"...", "dati":{...}}]}
\`\`\`
"articoli" = righe lette dal documento (prezzo unitario netto senza IVA). Se il documento va caricato in magazzino usa l'azione "carico_officina" (lo propone il sistema, non serve che la scrivi).
Tipi di azione e dati (usa gli id presenti nei dati quando modifichi):
- "aggiorna_prezzo": {"part_id","acquisto"?,"vendita"?}
- "modifica_articolo": {"part_id","nome"?,"codice"?,"fornitore"?,"scorta_minima"?,"posizione"?,"vendita"?}
- "nuovo_articolo": {"nome","codice","quantita","acquisto","vendita","fornitore"} (sempre in magazzino Officina)
- "nuovo_fornitore": {"nome","telefono"?,"email"?,"note"?}
- "nuovo_cliente": {"nome","telefono"?,"email"?,"note"?}
- "nuovo_lavoro": {"customer_id","mezzo","descrizione","prezzo"?,"data"?}
- "modifica_lavoro": {"job_id","stato"? (da_fare|in_corso|collaudo|in_sospeso|completato),"prezzo"?,"note"?,"descrizione"?,"data"?}
- "rifornimento": {"vehicle_id","importo","litri"?,"prezzo_litro"?,"km"?,"data"?}
- "modifica_lavoro" accetta anche "priorita" (urgente|normale|bassa), "difetto", "codici_centralina" (lista), "soluzione"
- "nuova_spesa": {"fornitore","categoria" (${CATEGORIES.join(" | ")}),"numero"?,"data"?,"scadenza"?,"totale","iva"?,"pagata"?}
- "segna_pagata": {"expense_id"}   - "incassa_fattura": {"invoice_id"}
- "trasferisci_furgone": {"part_id","vehicle_id","quantita"} (dal Magazzino Officina al furgone; crea la voce sul furgone se manca)
- "rettifica_giacenza": {"part_id","quantita"} (nuova giacenza reale)
- "nuovo_mezzo": {"nome","targa"?,"pompa"?} (archivio mezzi/trattori dei clienti)
- "nuovo_veicolo": {"nome","tipo" (furgone|personale),"targa"?,"marca"?,"modello"?,"km"?,"note"?,"scadenza_bollo"?,"scadenza_revisione"?,"scadenza_assicurazione"?} (flotta: furgone aziendale con inventario, oppure auto personale/altro mezzo senza inventario)
- "modifica_veicolo": {"vehicle_id","nome"?,"tipo"?,"targa"?,"marca"?,"modello"?,"km"?,"note"?,"scadenza_bollo"?,"scadenza_revisione"?,"scadenza_assicurazione"?}
- "modifica_lavoro" accetta anche "da_fatturare" (true|false: solo promemoria, nessuna fattura emessa)
NON proporre mai di creare o emettere fatture: si emettono solo su Aruba e si importano da Entrate/Uscite (puoi suggerire di segnare il lavoro "Da fatturare").
- "nuova_comparazione": {"categoria" (${COMPARE_CATEGORIES.join(" | ")}),"marca"?,"codice","equivalenti":["Marca Codice"],"applicazioni":["mezzo / motore / pompa"],"note"?,"fonte"?} (scheda dell'archivio comparazioni, separato da magazzino e contabilità)
- "nuova_scheda_tecnica": {"tipo":"storica|teoria","categoria" (${TECH_CATEGORIES.join(" | ")}),"titolo","codice_pompa"?,"marca"?,"anno"?,"valori"?,"testo"?,"allega_foto":true} (l'immagine inviata viene allegata)
Ometti il blocco se non ci sono articoli né azioni. Non inventare id, prezzi o codici.`;

// estrae il blocco ```azioni``` dalla risposta
export function splitActions(reply: string): { text: string; payload: Rec | null } {
  const m = reply.match(/```azioni\s*([\s\S]*?)```/i);
  if (!m) return { text: reply, payload: null };
  try {
    const payload = JSON.parse(m[1]) as Rec;
    return { text: reply.replace(m[0], "").trim(), payload };
  } catch {
    return { text: reply.replace(m[0], "").trim(), payload: null };
  }
}

// confronto prezzi con il magazzino officina + proposte (anteprime leggibili create qui, non da Gemini)
export async function prepareActions(payload: Rec | null): Promise<{ note: string; actions: AiAction[]; choices: string[] }> {
  if (!payload) return { note: "", actions: [], choices: [] };
  const choices = ((payload.scelte as unknown[]) ?? []).map((x) => s(x)).filter(Boolean).slice(0, 5);
  const actions: AiAction[] = [];
  const lines: string[] = [];
  const doc = (payload.documento as Rec) ?? {};
  const supplier = s(doc.fornitore);
  const docCat: Category = classify(supplier, ((payload.articoli as Rec[]) ?? []).map((a) => ({ name: s(a.nome), code: s(a.codice) })));
  // bollette, utenze e consulenze: niente magazzino, una sola uscita "da pagare"
  if (supplier && NO_WAREHOUSE.includes(docCat)) {
    const tot = num(doc.totale) || ((payload.articoli as Rec[]) ?? []).reduce((a, x) => a + num(x.quantita || 1) * num(x.prezzo_unitario), 0);
    const exp = await describe("nuova_spesa", { fornitore: supplier, categoria: docCat, numero: doc.numero, data: doc.data, scadenza: doc.scadenza, totale: tot, iva: doc.iva });
    const extra: AiAction[] = [];
    for (const a of ((payload.azioni as Rec[]) ?? []).filter((x) => s(x.tipo) !== "nuova_spesa" && s(x.tipo) !== "nuovo_articolo").slice(0, 10)) {
      const act = await describe(s(a.tipo), (a.dati as Rec) ?? {});
      if (act) extra.push(act);
    }
    return { note: `\n\n_${docCat}: registrata come uscita da pagare, nessun articolo in magazzino._`, actions: [...(exp ? [exp] : []), ...extra], choices };
  }
  const rows: Rec[] = [];
  // più foto/documenti nello stesso invio: stesso codice (senza spazi, punti, trattini) = una sola riga, quantità sommate
  const ncode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const merged = new Map<string, Rec>();
  for (const a of ((payload.articoli as Rec[]) ?? []).slice(0, 150)) {
    const k = ncode(s(a.codice)) || `n:${s(a.nome).toLowerCase()}`;
    const prev = merged.get(k);
    if (prev) prev.quantita = num(prev.quantita) + num(a.quantita);
    else merged.set(k, { ...a });
  }
  for (const a of [...merged.values()].slice(0, 100)) {
    const name = s(a.nome);
    const code = s(a.codice);
    if (!name && !code) continue;
    const qty = num(a.quantita);
    const price = r2(num(a.prezzo_unitario));
    // il codice articolo/costruttore è la chiave: se esiste, niente doppione e la descrizione salvata resta quella
    const twin = await officinaMatch(code ? "" : name, code);
    rows.push({ name: twin ? twin.name : name || code, code: twin ? twin.code || code : code, quantity: qty, net_price: twin ? 0 : price, part_id: twin?.id, _price: price });
    if (!twin) {
      lines.push(`- **${name || code}**${code ? ` (${code})` : ""}: nuovo articolo · ${qty} pz · ${eur(price)}`);
      continue;
    }
    lines.push(`- **${twin.name}**${twin.code ? ` (${twin.code})` : ""}: già in magazzino · giacenza ${twin.quantity} → ${r2(twin.quantity + qty)} pz${name && name.toLowerCase() !== twin.name.toLowerCase() ? ` · descrizione del documento "${name}" ignorata (resta la tua)` : ""}`);
    const cur = r2(twin.purchase_price || 0);
    const diff = r2(price - cur);
    if (price > 0 && Math.abs(diff) >= 0.01) {
      const pct = cur > 0 ? ` (${diff > 0 ? "+" : ""}${Math.round((diff / cur) * 100)}%)` : "";
      lines.push(`- **${twin.name}**${twin.code ? ` (${twin.code})` : ""}: attuale ${eur(cur)} → nuovo ${eur(price)} · ${diff > 0 ? "+" : ""}${eur(diff)}${pct}`);
      actions.push({ id: rid(), type: "aggiorna_prezzo", summary: `Prezzo acquisto ${twin.name}: ${eur(cur)} → ${eur(price)}`, data: { part_id: twin.id, acquisto: price } });
    } else lines.push(`- **${twin.name}**${twin.code ? ` (${twin.code})` : ""}: prezzo invariato ${eur(cur)}`);
  }
  const loadRows = rows.filter((r) => num(r.quantity) > 0);
  if (loadRows.length) {
    const pcs = loadRows.reduce((t, r) => t + num(r.quantity), 0);
    const tot = loadRows.reduce((a, r) => a + num(r.quantity) * num(r._price), 0);
    if (supplier && tot > 0 && !((payload.azioni as Rec[]) ?? []).some((x) => s(x.tipo) === "nuova_spesa")) {
      const exp = await describe("nuova_spesa", { fornitore: supplier, categoria: "Ricambi & Ferramenta", numero: doc.numero, data: doc.data, scadenza: doc.scadenza, totale: num(doc.totale) || Math.round(tot * 100) / 100, iva: doc.iva });
      if (exp) actions.unshift(exp);
    }
    actions.unshift({
      id: rid(), type: "carico_officina",
      summary: `Carica ${loadRows.length} articoli (${pcs} pz) nel Magazzino Officina${supplier ? ` · fornitore ${supplier}` : ""} (prezzi esistenti non cambiati)`,
      data: { supplier, doc_number: s(doc.numero), doc_date: s(doc.data), rows: loadRows },
    });
  }
  for (const a of ((payload.azioni as Rec[]) ?? []).slice(0, 30)) {
    const act = await describe(s(a.tipo), (a.dati as Rec) ?? {});
    if (act) actions.push(act);
  }
  const note = lines.length ? `\n\n**Confronto prezzi con il Magazzino Officina**\n${lines.join("\n")}\n\n_I prezzi non vengono cambiati in automatico: scegli tu cosa confermare._` : "";
  return { note, actions, choices };
}

async function describe(type: string, d: Rec): Promise<AiAction | null> {
  const mk = (summary: string) => ({ id: rid(), type, summary, data: d });
  const part = async () => (s(d.part_id) ? await safe(api.get<Rec>(`/api/parts/${s(d.part_id)}`), null as Rec | null) : null);
  switch (type) {
    case "aggiorna_prezzo": {
      const p = await part();
      if (!p) return null;
      const bits = [d.acquisto != null ? `acquisto ${eur(p.purchase_price)} → ${eur(d.acquisto)}` : "", d.vendita != null ? `vendita ${eur(p.sale_price)} → ${eur(d.vendita)}` : ""].filter(Boolean);
      return bits.length ? mk(`Prezzo ${p.name}: ${bits.join(", ")}`) : null;
    }
    case "modifica_articolo": {
      const p = await part();
      if (!p) return null;
      const f = Object.entries(d).filter(([k]) => k !== "part_id").map(([k, v]) => `${k.replace("_", " ")}: ${s(v)}`);
      return f.length ? mk(`Modifica ${p.name} · ${f.join(", ")}`) : null;
    }
    case "nuovo_articolo":
      return s(d.nome) ? mk(`Nuovo articolo in Officina: ${s(d.nome)}${s(d.codice) ? ` (${s(d.codice)})` : ""} · ${num(d.quantita)} pz · acquisto ${eur(d.acquisto)}`) : null;
    case "nuovo_fornitore":
      return s(d.nome) ? mk(`Nuovo fornitore: ${s(d.nome)}${s(d.telefono) ? ` · ${s(d.telefono)}` : ""}`) : null;
    case "nuovo_cliente":
      return s(d.nome) ? mk(`Nuovo cliente: ${s(d.nome)}${s(d.telefono) ? ` · ${s(d.telefono)}` : ""}`) : null;
    case "nuovo_lavoro": {
      const c = s(d.customer_id) ? await safe(api.get<Rec>(`/api/customers/${s(d.customer_id)}`), null as Rec | null) : null;
      return c ? mk(`Nuovo lavoro per ${s(c.name)}: ${s(d.descrizione) || s(d.mezzo)}${d.prezzo ? ` · ${eur(d.prezzo)}` : ""}`) : null;
    }
    case "modifica_lavoro": {
      const j = s(d.job_id) ? await safe(api.get<Rec>(`/api/jobs/${s(d.job_id)}`), null as Rec | null) : null;
      if (!j) return null;
      const f = Object.entries(d).filter(([k]) => k !== "job_id").map(([k, v]) => `${k}: ${k === "prezzo" ? eur(v) : s(v)}`);
      return f.length ? mk(`Lavoro ${s(j.customer_name)} (${s(j.description).slice(0, 40)}) · ${f.join(", ")}`) : null;
    }
    case "nuova_spesa": {
      const cat = (CATEGORIES as readonly string[]).includes(s(d.categoria)) ? s(d.categoria) : classify(s(d.fornitore));
      d.categoria = cat;
      return num(d.totale) > 0 ? mk(`Uscita ${d.pagata ? "pagata" : "da pagare"}: ${s(d.fornitore) || "Fornitore"}${s(d.numero) ? ` n. ${s(d.numero)}` : ""} · ${eur(d.totale)}${d.iva ? ` (IVA ${eur(d.iva)})` : ""} · ${cat}${s(d.scadenza) ? ` · scade ${s(d.scadenza)}` : ""}`) : null;
    }
    case "segna_pagata": {
      const list = (await safe(api.get<{ items: Rec[] }>("/api/expenses"), { items: [] as Rec[] })).items ?? [];
      const e = list.find((x) => x.id === d.expense_id);
      return e && !e.paid ? mk(`Segna pagata: ${s(e.title || e.category)} · ${eur(e.amount)}`) : null;
    }
    case "incassa_fattura": {
      const i = s(d.invoice_id) ? await safe(api.get<Rec>(`/api/invoices/${s(d.invoice_id)}`), null as Rec | null) : null;
      return i && i.status !== "pagata" ? mk(`Incassa fattura ${s(i.number)} di ${s(i.customer_name)} · ${eur(num(i.amount) - num(i.paid_amount))}`) : null;
    }
    case "trasferisci_furgone": {
      const p = await part();
      const vans = (await safe(api.get<Rec[]>("/api/vehicles"), [])) ?? [];
      const v = vans.find((x) => x.id === d.vehicle_id) ?? (vans.length === 1 ? vans[0] : undefined); // con più furgoni serve quello indicato
      if (!p || !v || p.vehicle_id || !(num(d.quantita) > 0)) return null;
      d.vehicle_id = v.id;
      d.quantita = Math.min(num(d.quantita), num(p.quantity));
      return num(d.quantita) > 0 ? mk(`${s(p.name)}: ${num(d.quantita)} pz Officina → ${s(v.name)} (in Officina ne restano ${num(p.quantity) - num(d.quantita)})`) : null;
    }
    case "rettifica_giacenza": {
      const p = await part();
      return p && d.quantita != null ? mk(`Rettifica giacenza ${s(p.name)}: ${num(p.quantity)} → ${num(d.quantita)} pz`) : null;
    }
    case "nuovo_veicolo":
      return s(d.nome) ? mk(`Nuovo ${s(d.tipo) === "personale" ? "veicolo personale" : "furgone aziendale"} in flotta: ${s(d.nome)}${s(d.targa) ? ` (${s(d.targa)})` : ""}${s(d.modello) ? ` · ${s(d.marca)} ${s(d.modello)}` : ""}`) : null;
    case "modifica_veicolo": {
      const v = ((await safe(api.get<Rec[]>("/api/vehicles"), [])) ?? []).find((x) => x.id === d.vehicle_id);
      if (!v) return null;
      const f = Object.entries(d).filter(([k]) => k !== "vehicle_id").map(([k, val]) => `${k}: ${s(val)}`);
      return f.length ? mk(`Modifica ${s(v.name)} · ${f.join(", ")}`) : null;
    }
    case "nuova_scheda_tecnica":
      return s(d.titolo) || s(d.codice_pompa) ? mk(`${s(d.tipo) === "teoria" ? "Documento teoria" : "Taratura storica"}: ${s(d.titolo) || s(d.codice_pompa)}${s(d.anno) ? ` (${s(d.anno)})` : ""}${s(d.valori) ? ` · ${s(d.valori).split("\n").length} valori` : ""}${d.allega_foto ? " · con foto" : ""}`) : null;
    case "nuova_comparazione": {
      const eq = Array.isArray(d.equivalenti) ? d.equivalenti.map(s).filter(Boolean) : [];
      const ap = Array.isArray(d.applicazioni) ? d.applicazioni.map(s).filter(Boolean) : [];
      return s(d.codice) ? mk(`Archivio comparazioni · ${s(d.categoria) || "Altro"}: ${s(d.marca) ? `${s(d.marca)} ` : ""}${s(d.codice)}${eq.length ? ` = ${eq.join(", ")}` : ""}${ap.length ? ` · applicazioni: ${ap.join(", ")}` : ""}`.slice(0, 400)) : null;
    }
    case "nuovo_mezzo":
      return s(d.nome) ? mk(`Nuovo mezzo in archivio: ${s(d.nome)}${s(d.targa) ? ` (${s(d.targa)})` : ""}${s(d.pompa) ? ` · pompa ${s(d.pompa)}` : ""}`) : null;
    case "rifornimento": {
      if (!s(d.vehicle_id) || !(num(d.importo) > 0)) return null;
      const v = ((await safe(api.get<Rec[]>("/api/vehicles"), [])) ?? []).find((x) => x.id === d.vehicle_id);
      return v ? mk(`Rifornimento ${s(v.name)}: ${eur(d.importo)}${d.litri ? ` · ${num(d.litri)} L` : ""}${d.data ? ` · ${s(d.data)}` : ""}`) : null;
    }
  }
  return null;
}

// esegue SOLO le azioni confermate dall'utente
export async function runActions(actions: AiAction[]): Promise<{ id: string; ok: boolean; message: string }[]> {
  const out: { id: string; ok: boolean; message: string }[] = [];
  for (const a of actions) {
    const d = a.data;
    try {
      let message = "Fatto";
      if (a.type === "carico_officina") {
        const rows = ((d.rows as Rec[]) ?? []).map(({ _price, ...r }) => r);
        const r = await api.post<{ updated: number; created: number }>("/api/parts/scan/apply", { ...d, rows, warehouse: "officina", vehicle_id: null });
        message = `Officina: ${r.created} nuovi, ${r.updated} aggiornati`;
      } else if (a.type === "aggiorna_prezzo") {
        await api.patch(`/api/parts/${s(d.part_id)}`, { ...(d.acquisto != null ? { purchase_price: num(d.acquisto) } : {}), ...(d.vendita != null ? { sale_price: num(d.vendita) } : {}) });
        message = "Prezzo aggiornato";
      } else if (a.type === "modifica_articolo") {
        const b: Rec = {};
        if (d.nome != null) b.name = s(d.nome);
        if (d.codice != null) b.code = s(d.codice);
        if (d.fornitore != null) b.supplier = s(d.fornitore);
        if (d.scorta_minima != null) b.min_stock = num(d.scorta_minima);
        if (d.posizione != null) b.location = s(d.posizione);
        if (d.vendita != null) b.sale_price = num(d.vendita);
        await api.patch(`/api/parts/${s(d.part_id)}`, b);
        message = "Articolo aggiornato";
      } else if (a.type === "nuovo_articolo") {
        await api.post("/api/parts", { name: s(d.nome), code: s(d.codice), quantity: num(d.quantita), purchase_price: num(d.acquisto), sale_price: num(d.vendita), supplier: s(d.fornitore), vehicle_id: null });
        message = "Articolo in Officina";
      } else if (a.type === "nuovo_fornitore") {
        await api.post("/api/suppliers", { name: s(d.nome), phone: s(d.telefono), email: s(d.email), notes: s(d.note) });
        message = "Fornitore salvato";
      } else if (a.type === "nuovo_cliente") {
        await api.post("/api/customers", { name: s(d.nome), phone: s(d.telefono), email: s(d.email), notes: s(d.note) });
        message = "Cliente salvato";
      } else if (a.type === "nuovo_lavoro") {
        await api.post("/api/jobs", { customer_id: s(d.customer_id), vehicle: s(d.mezzo), description: s(d.descrizione), price: num(d.prezzo), scheduled_date: s(d.data) || null });
        message = "Lavoro creato";
      } else if (a.type === "modifica_lavoro") {
        const b: Rec = {};
        if (d.stato != null) b.status = s(d.stato);
        if (d.prezzo != null) b.price = num(d.prezzo);
        if (d.note != null) b.notes = s(d.note);
        if (d.descrizione != null) b.description = s(d.descrizione);
        if (d.data != null) b.scheduled_date = s(d.data);
        if (d.da_fatturare != null) b.to_invoice = d.da_fatturare === true || s(d.da_fatturare) === "true";
        if (d.priorita != null) b.priority = s(d.priorita) === "media" ? "normale" : s(d.priorita);
        if (d.difetto != null) b.fault = s(d.difetto);
        if (d.soluzione != null) b.solution = s(d.soluzione);
        if (Array.isArray(d.codici_centralina)) b.error_codes = (d.codici_centralina as unknown[]).map(s).filter(Boolean);
        await api.patch(`/api/jobs/${s(d.job_id)}`, b);
        message = "Lavoro aggiornato";
      } else if (a.type === "nuova_spesa") {
        const today = new Date().toISOString().slice(0, 10);
        await api.post("/api/expenses", {
          category: s(d.categoria), title: `${s(d.fornitore) || "Fornitore"}${s(d.numero) ? ` n. ${s(d.numero)}` : ""}`, amount: num(d.totale), vat: num(d.iva), due_date: s(d.scadenza) || s(d.data) || today,
          supplier: s(d.fornitore).slice(0, 80), doc_number: s(d.numero), doc_date: s(d.data), paid: !!d.pagata, recurrence: "none", notes: "Da Diesel AI",
        });
        message = "Uscita registrata";
      } else if (a.type === "segna_pagata") {
        await api.post(`/api/expenses/${s(d.expense_id)}/pay`, {});
        message = "Segnata pagata";
      } else if (a.type === "incassa_fattura") {
        const i = await api.get<Rec>(`/api/invoices/${s(d.invoice_id)}`);
        await api.post(`/api/invoices/${s(d.invoice_id)}/payments`, { amount: Math.round((num(i.amount) - num(i.paid_amount)) * 100) / 100, method: "bonifico", note: "Da Diesel AI" });
        message = "Incassata";
      } else if (a.type === "trasferisci_furgone") {
        await api.post(`/api/parts/${s(d.part_id)}/transfer`, { to: s(d.vehicle_id), quantity: num(d.quantita) });
        message = "Spostato sul furgone";
      } else if (a.type === "rettifica_giacenza") {
        await api.patch(`/api/parts/${s(d.part_id)}`, { quantity: num(d.quantita) });
        message = "Giacenza rettificata";
      } else if (a.type === "nuovo_veicolo" || a.type === "modifica_veicolo") {
        const b: Rec = {};
        if (d.nome != null) b.name = s(d.nome);
        if (d.targa != null) b.plate = s(d.targa);
        if (d.marca != null) b.brand = s(d.marca);
        if (d.modello != null) b.model = s(d.modello);
        if (d.km != null) b.km = num(d.km);
        if (d.note != null) b.notes = s(d.note);
        if (d.tipo != null) b.vehicle_type = s(d.tipo) === "personale" ? "personale" : "furgone";
        else if (a.type === "nuovo_veicolo") b.vehicle_type = "furgone";
        if (d.scadenza_bollo != null) b.bollo_expiry = s(d.scadenza_bollo);
        if (d.scadenza_revisione != null) b.revisione_expiry = s(d.scadenza_revisione);
        if (d.scadenza_assicurazione != null) b.insurance_expiry = s(d.scadenza_assicurazione);
        if (a.type === "nuovo_veicolo") await api.post("/api/vehicles", b);
        else await api.patch(`/api/vehicles/${s(d.vehicle_id)}`, b);
        message = a.type === "nuovo_veicolo" ? "Veicolo aggiunto" : "Veicolo aggiornato";
      } else if (a.type === "nuova_scheda_tecnica") {
        const img = s(d._image);
        const cat = (TECH_CATEGORIES as readonly string[]).includes(s(d.categoria)) ? s(d.categoria) : s(d.tipo) === "teoria" ? "Pompe" : "Slide storiche";
        await saveTech({ kind: s(d.tipo) === "teoria" ? "teoria" : "storica", category: cat as (typeof TECH_CATEGORIES)[number], title: s(d.titolo), pump_code: s(d.codice_pompa), brand: s(d.marca), year: s(d.anno), values: s(d.valori), text: s(d.testo), files: img && d.allega_foto ? [{ ref: img, name: "foto.jpg", mime: "image/jpeg" }] : [] });
        message = "Scheda tecnica salvata";
      } else if (a.type === "nuova_comparazione") {
        await saveCompare({ category: s(d.categoria) as never, brand: s(d.marca), code: s(d.codice), equivalents: Array.isArray(d.equivalenti) ? d.equivalenti.map(s) : [], applications: Array.isArray(d.applicazioni) ? d.applicazioni.map(s) : [], notes: s(d.note), source: s(d.fonte) || "Da Diesel AI" });
        message = "Scheda salvata nell'archivio comparazioni";
      } else if (a.type === "nuovo_mezzo") {
        await upsertTractor({ name: s(d.nome), plate: s(d.targa), pump: s(d.pompa), notes: "Da Diesel AI" });
        message = "Mezzo in archivio";
      } else if (a.type === "rifornimento") {
        const amount = num(d.importo);
        const liters = num(d.litri) || null;
        await api.post(`/api/vehicles/${s(d.vehicle_id)}/costs`, {
          kind: "carburante", amount, liters, price_per_liter: num(d.prezzo_litro) || (liters ? r2(amount / liters) : null), km: num(d.km) || null,
          date: s(d.data) || new Date().toISOString().slice(0, 10), notes: "Da Diesel AI",
        });
        message = "Rifornimento salvato";
      } else throw new Error("Operazione non riconosciuta");
      out.push({ id: a.id, ok: true, message });
    } catch (e) {
      out.push({ id: a.id, ok: false, message: e instanceof Error ? e.message : "Errore" });
    }
  }
  return out;
}
