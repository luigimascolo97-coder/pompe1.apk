// EOBD: banca dati auto sul telefono (marche e modelli già caricati + auto aggiunte da te), codici errore più comuni
// e storico delle analisi. Tutto locale e incluso nel backup JSON (chiavi cars_v1 ed eobd_history_v1).
import { storage } from "@/src/utils/storage";

export const CARS_KEY = "cars_v1";
export const EOBD_HISTORY_KEY = "eobd_history_v1";

// marca -> modelli (dai più diffusi in Italia; veicoli commerciali inclusi)
const SEED: Record<string, string> = {
  "Abarth": "500|595|695|Punto Evo|124 Spider",
  "Alfa Romeo": "145|146|147|155|156|159|166|GT|GTV|Brera|Spider|MiTo|Giulietta|Giulia|Stelvio|Tonale|Junior",
  "Audi": "A1|A2|A3|A4|A5|A6|A7|A8|Q2|Q3|Q5|Q7|Q8|TT|80|100|A4 Allroad|A6 Allroad|e-tron",
  "BMW": "Serie 1|Serie 2|Serie 3|Serie 4|Serie 5|Serie 6|Serie 7|X1|X2|X3|X4|X5|X6|Z3|Z4|i3",
  "Chevrolet": "Matiz|Spark|Aveo|Kalos|Cruze|Captiva|Orlando|Lacetti|Nubira",
  "Chrysler": "Voyager|Grand Voyager|PT Cruiser|300C|Sebring",
  "Citroën": "C1|C2|C3|C3 Picasso|C3 Aircross|C4|C4 Picasso|C4 Cactus|C5|C5 Aircross|C8|Saxo|Xsara|Xsara Picasso|Berlingo|Jumpy|Jumper|Nemo|DS3|DS4|DS5",
  "Cupra": "Formentor|Leon|Ateca|Born",
  "Dacia": "Sandero|Logan|Duster|Dokker|Lodgy|Jogger|Spring",
  "Daewoo": "Matiz|Lanos|Nubira|Kalos",
  "Daihatsu": "Terios|Sirion|Cuore|Materia|Feroza",
  "DR": "DR1|DR3|DR4|DR5|DR6|DR 4.0|DR 5.0",
  "DS": "DS3|DS4|DS5|DS7|DS3 Crossback",
  "Fiat": "Panda|Panda 4x4|Punto|Grande Punto|Punto Evo|500|500L|500X|600|Uno|Tipo|Bravo|Brava|Stilo|Croma|Marea|Multipla|Idea|Seicento|Cinquecento|Palio|Sedici|Freemont|Qubo|Fiorino|Doblò|Scudo|Ducato|Talento|Strada|Fullback|Ulysse|Linea|Tempra|Regata",
  "Ford": "Fiesta|Focus|Mondeo|Ka|Ka+|Puma|Kuga|EcoSport|C-Max|S-Max|B-Max|Galaxy|Fusion|Escort|Edge|Ranger|Transit|Transit Connect|Transit Custom|Transit Courier|Tourneo",
  "Honda": "Civic|Jazz|Accord|CR-V|HR-V|FR-V|Insight",
  "Hyundai": "i10|i20|i30|i40|ix20|ix35|Tucson|Santa Fe|Kona|Atos|Getz|Accent|Matrix|H-1|Bayon",
  "Isuzu": "D-Max|Trooper|Rodeo",
  "Iveco": "Daily|Daily 35|Daily 50|Eurocargo|Massif|TurboDaily",
  "Jaguar": "X-Type|S-Type|XE|XF|XJ|E-Pace|F-Pace",
  "Jeep": "Renegade|Compass|Avenger|Cherokee|Grand Cherokee|Wrangler|Patriot|Commander",
  "Kia": "Picanto|Rio|Ceed|Stonic|Sportage|Sorento|Venga|Soul|Carens|Niro|Carnival|XCeed",
  "Lancia": "Ypsilon|Y|Musa|Delta|Lybra|Thesis|Phedra|Kappa|Dedra|Thema|Voyager|Zeta",
  "Land Rover": "Defender|Discovery|Discovery Sport|Freelander|Range Rover|Range Rover Sport|Range Rover Evoque|Range Rover Velar",
  "Lexus": "IS|CT|NX|RX|UX",
  "Mahindra": "Goa|KUV100|XUV500|Bolero",
  "Maserati": "Ghibli|Levante|Quattroporte|Grecale",
  "Mazda": "2|3|5|6|CX-3|CX-30|CX-5|CX-7|MX-5|BT-50|Premacy",
  "Mercedes": "Classe A|Classe B|Classe C|Classe E|Classe S|CLA|CLK|CLS|GLA|GLB|GLC|GLE|GLK|ML|Classe V|Vito|Viano|Sprinter|Citan|Vaneo|190|W124",
  "MG": "ZS|HS|MG3|MG4|ZR|ZT",
  "Mini": "One|Cooper|Cooper D|Cooper S|Clubman|Countryman|Paceman",
  "Mitsubishi": "Colt|Lancer|ASX|Outlander|Pajero|Pajero Sport|L200|Space Star",
  "Nissan": "Micra|Note|Juke|Qashqai|X-Trail|Almera|Primera|Pixo|Terrano|Navara|Pathfinder|Patrol|NV200|Primastar|Interstar|Cabstar|Leaf",
  "Opel": "Corsa|Astra|Insignia|Vectra|Zafira|Meriva|Agila|Adam|Karl|Mokka|Crossland|Grandland|Antara|Frontera|Tigra|Combo|Vivaro|Movano|Signum|Omega",
  "Peugeot": "106|107|108|206|207|208|306|307|308|406|407|508|807|1007|2008|3008|5008|Bipper|Partner|Rifter|Expert|Boxer|Ranch",
  "Piaggio": "Porter|Porter Maxxi|Quargo|Ape",
  "Porsche": "Cayenne|Macan|Panamera",
  "Renault": "Clio|Twingo|Mégane|Scénic|Captur|Kadjar|Koleos|Laguna|Modus|Espace|Talisman|Arkana|Austral|Kangoo|Trafic|Master|Express|R5|R19",
  "Rover": "25|45|75|200|400|600",
  "Saab": "9-3|9-5|900",
  "Seat": "Ibiza|Leon|Arona|Ateca|Tarraco|Altea|Toledo|Cordoba|Alhambra|Mii|Exeo|Arosa|Inca",
  "Skoda": "Fabia|Octavia|Superb|Rapid|Scala|Kamiq|Karoq|Kodiaq|Yeti|Roomster|Citigo|Felicia",
  "Smart": "ForTwo|ForFour|Roadster",
  "SsangYong": "Tivoli|Korando|Rexton|Kyron|Actyon|Rodius|Musso",
  "Subaru": "Impreza|Forester|Outback|Legacy|XV|Justy",
  "Suzuki": "Swift|Ignis|Vitara|Grand Vitara|SX4|S-Cross|Jimny|Alto|Splash|Wagon R|Baleno|Celerio",
  "Tata": "Indica|Indigo|Safari|Xenon|Telcoline",
  "Toyota": "Yaris|Aygo|Aygo X|Corolla|Auris|Avensis|C-HR|RAV4|Verso|Corolla Verso|Prius|Land Cruiser|Hilux|Proace|Proace City|Urban Cruiser|iQ",
  "Volkswagen": "Polo|Golf|Golf Plus|Passat|Lupo|Fox|Up!|Bora|Jetta|Touran|Tiguan|T-Roc|T-Cross|Touareg|Sharan|Scirocco|Maggiolino|Arteon|Caddy|Transporter|Multivan|Crafter|LT|Amarok",
  "Volvo": "C30|S40|V40|V50|S60|V60|V70|S80|V90|XC40|XC60|XC70|XC90",
};

export interface CarEntry { id: string; brand: string; model: string; engine: string; notes: string; created_at: string }
export interface EobdRecord { id: string; date: string; car: string; codes: string[]; symptoms: string; answer: string; model: string }

const rid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const listMyCars = async () => ((await storage.getItem(CARS_KEY, null as never)) as CarEntry[] | null) ?? [];

// marche e modelli: predefiniti + aggiunti sul telefono
export async function carCatalog(): Promise<{ brands: string[]; models: (brand: string) => { model: string; engine: string; notes: string; mine: boolean }[]; total: number }> {
  const mine = await listMyCars();
  const brands = [...new Set([...Object.keys(SEED), ...mine.map((c) => c.brand)])].sort((a, b) => a.localeCompare(b));
  const models = (brand: string) => {
    const key = Object.keys(SEED).find((b) => same(b, brand));
    const base = (key ? SEED[key].split("|") : []).map((model) => ({ model, engine: "", notes: "", mine: false }));
    const extra = mine.filter((c) => same(c.brand, brand)).map((c) => ({ model: c.model, engine: c.engine, notes: c.notes, mine: true }));
    return [...extra, ...base.filter((b) => !extra.some((e) => same(e.model, b.model)))];
  };
  return { brands, models, total: Object.values(SEED).reduce((a, m) => a + m.split("|").length, 0) + mine.length };
}

export async function addCar(c: { brand: string; model: string; engine?: string; notes?: string }) {
  const brand = c.brand.trim();
  const model = c.model.trim();
  if (!brand || !model) throw new Error("Scrivi marca e modello");
  const all = await listMyCars();
  const official = Object.keys(SEED).find((b) => same(b, brand)) ?? all.find((x) => same(x.brand, brand))?.brand ?? brand; // stessa grafia della marca già presente
  const i = all.findIndex((x) => same(x.brand, official) && same(x.model, model));
  const next: CarEntry = { id: i >= 0 ? all[i].id : rid("car"), brand: official, model, engine: (c.engine ?? "").trim(), notes: (c.notes ?? "").trim(), created_at: i >= 0 ? all[i].created_at : new Date().toISOString() };
  if (i >= 0) all[i] = next;
  else all.push(next);
  await storage.setItem(CARS_KEY, all as never);
  return next;
}
export async function deleteCar(id: string) {
  await storage.setItem(CARS_KEY, (await listMyCars()).filter((c) => c.id !== id) as never);
}

export const listEobdHistory = async () => ((await storage.getItem(EOBD_HISTORY_KEY, null as never)) as EobdRecord[] | null) ?? [];
export async function saveEobdRecord(r: Omit<EobdRecord, "id" | "date">) {
  const all = await listEobdHistory();
  const rec: EobdRecord = { ...r, id: rid("eobd"), date: new Date().toISOString() };
  await storage.setItem(EOBD_HISTORY_KEY, [rec, ...all].slice(0, 200) as never);
  return rec;
}
export async function deleteEobdRecord(id: string) {
  await storage.setItem(EOBD_HISTORY_KEY, (await listEobdHistory()).filter((r) => r.id !== id) as never);
}

// codici scritti a mano o dettati: "p0087, P 0401" -> ["P0087", "P0401"]
export const parseCodes = (text: string) => [...new Set((text.toUpperCase().match(/[PCBU][\s-]?[0-9A-F]{4}/g) ?? []).map((c) => c.replace(/[\s-]/g, "")))];

// significato generico dei codici più frequenti sui diesel (consultabile senza internet)
const DTC: Record<string, string> = {
  P0001: "Regolatore volume carburante: circuito aperto", P0002: "Regolatore volume carburante: prestazioni fuori campo", P0003: "Regolatore volume carburante: segnale basso", P0004: "Regolatore volume carburante: segnale alto",
  P0016: "Correlazione albero motore / albero a camme (fasatura)", P0045: "Elettrovalvola sovralimentazione turbo: circuito aperto", P0046: "Attuatore turbo: prestazioni fuori campo", P0047: "Elettrovalvola turbo: segnale basso", P0048: "Elettrovalvola turbo: segnale alto",
  P0069: "Pressione collettore / pressione atmosferica non coerenti", P0087: "Pressione rail troppo bassa", P0088: "Pressione rail troppo alta", P0089: "Regolatore pressione carburante: prestazioni", P0090: "Regolatore pressione carburante: circuito aperto", P0091: "Regolatore pressione carburante: segnale basso", P0092: "Regolatore pressione carburante: segnale alto", P0093: "Perdita importante nell'impianto carburante",
  P0100: "Debimetro: circuito difettoso", P0101: "Debimetro: valori fuori campo", P0102: "Debimetro: segnale basso", P0103: "Debimetro: segnale alto", P0105: "Sensore pressione collettore (MAP): circuito", P0106: "Sensore pressione collettore: valori fuori campo", P0110: "Sensore temperatura aria aspirata: circuito", P0115: "Sensore temperatura liquido motore: circuito", P0117: "Sensore temperatura motore: segnale basso", P0118: "Sensore temperatura motore: segnale alto", P0120: "Sensore pedale / farfalla: circuito", P0128: "Termostato: motore non raggiunge la temperatura",
  P0180: "Sensore temperatura gasolio: circuito", P0190: "Sensore pressione rail: circuito", P0191: "Sensore pressione rail: valori fuori campo", P0192: "Sensore pressione rail: segnale basso", P0193: "Sensore pressione rail: segnale alto",
  P0200: "Iniettori: circuito difettoso", P0201: "Iniettore cilindro 1: circuito", P0202: "Iniettore cilindro 2: circuito", P0203: "Iniettore cilindro 3: circuito", P0204: "Iniettore cilindro 4: circuito", P0205: "Iniettore cilindro 5: circuito", P0206: "Iniettore cilindro 6: circuito",
  P0216: "Anticipo iniezione: circuito di controllo", P0230: "Pompa carburante: circuito primario", P0234: "Sovrapressione turbo", P0235: "Sensore pressione turbo: circuito", P0236: "Sensore pressione turbo: valori fuori campo", P0237: "Sensore pressione turbo: segnale basso", P0238: "Sensore pressione turbo: segnale alto", P0251: "Pompa iniezione: dosaggio carburante", P0252: "Pompa iniezione: dosaggio fuori campo", P0263: "Cilindro 1: contributo / bilanciamento", P0266: "Cilindro 2: contributo / bilanciamento", P0269: "Cilindro 3: contributo / bilanciamento", P0272: "Cilindro 4: contributo / bilanciamento", P0299: "Pressione turbo insufficiente",
  P0300: "Mancate accensioni casuali", P0301: "Mancate accensioni cilindro 1", P0302: "Mancate accensioni cilindro 2", P0303: "Mancate accensioni cilindro 3", P0304: "Mancate accensioni cilindro 4", P0335: "Sensore giri albero motore: circuito", P0336: "Sensore giri: valori fuori campo", P0340: "Sensore di fase albero a camme: circuito", P0341: "Sensore di fase: valori fuori campo", P0380: "Candelette: circuito", P0381: "Spia candelette: circuito", P0382: "Candelette: circuito B",
  P0400: "Ricircolo gas di scarico (EGR): flusso difettoso", P0401: "EGR: flusso insufficiente", P0402: "EGR: flusso eccessivo", P0403: "Elettrovalvola EGR: circuito", P0404: "EGR: valori fuori campo", P0405: "Sensore posizione EGR: segnale basso", P0406: "Sensore posizione EGR: segnale alto", P0420: "Efficienza catalizzatore sotto soglia", P0470: "Sensore pressione gas di scarico: circuito", P0471: "Sensore pressione gas di scarico: valori fuori campo", P0480: "Elettroventola: circuito", P0500: "Sensore velocità veicolo", P0504: "Interruttore freno: segnali non coerenti", P0544: "Sensore temperatura gas di scarico: circuito", P0545: "Sensore temperatura gas di scarico: segnale basso", P0546: "Sensore temperatura gas di scarico: segnale alto", P0560: "Tensione di alimentazione impianto", P0562: "Tensione impianto bassa", P0563: "Tensione impianto alta", P0571: "Interruttore freno / cruise: circuito",
  P0600: "Linea di comunicazione seriale", P0603: "Centralina: memoria interna", P0606: "Centralina motore: processore", P0607: "Centralina: prestazioni", P0611: "Modulo comando iniettori", P0627: "Pompa carburante: circuito di comando aperto", P0638: "Farfalla motorizzata: valori fuori campo", P0641: "Tensione di riferimento sensori A", P0651: "Tensione di riferimento sensori B", P0670: "Centralina candelette: circuito", P0671: "Candeletta cilindro 1", P0672: "Candeletta cilindro 2", P0673: "Candeletta cilindro 3", P0674: "Candeletta cilindro 4", P0683: "Comunicazione centralina candelette", P0700: "Guasto centralina cambio",
  P1180: "Sensore temperatura gasolio (codice costruttore)", P1403: "Elettrovalvola EGR (codice costruttore)",
  P2002: "Filtro antiparticolato (DPF): efficienza sotto soglia", P2008: "Farfalle di aspirazione (swirl): circuito aperto", P2015: "Sensore posizione collettore di aspirazione", P2031: "Sensore temperatura gas di scarico 2: circuito", P2033: "Sensore temperatura gas di scarico 2: segnale alto", P2080: "Sensore temperatura gas di scarico: valori fuori campo", P2100: "Motorino farfalla: circuito aperto", P2120: "Sensore pedale acceleratore D: circuito", P2135: "Sensori pedale / farfalla: segnali non coerenti", P2138: "Sensori pedale acceleratore: segnali non coerenti", P2146: "Alimentazione iniettori gruppo A: circuito aperto", P2149: "Alimentazione iniettori gruppo B: circuito aperto", P2226: "Sensore pressione atmosferica: circuito", P2263: "Sovralimentazione turbo: prestazioni", P2264: "Sensore acqua nel gasolio: circuito", P2269: "Acqua nel gasolio", P2279: "Aspirazione: infiltrazione d'aria", P2291: "Pressione comando iniettori troppo bassa all'avviamento", P2293: "Regolatore pressione carburante 2: prestazioni", P2413: "EGR: prestazioni", P2452: "Sensore pressione differenziale DPF: circuito", P2453: "Sensore pressione differenziale DPF: valori fuori campo", P2454: "Sensore pressione differenziale DPF: segnale basso", P2455: "Sensore pressione differenziale DPF: segnale alto", P2458: "Rigenerazione DPF: durata", P2459: "Rigenerazione DPF: frequenza", P2463: "DPF intasato: accumulo di fuliggine", P2562: "Sensore posizione turbo: circuito", P2563: "Sensore posizione turbo: valori fuori campo", P20EE: "Efficienza catalizzatore SCR (AdBlue) sotto soglia", P203F: "Livello AdBlue troppo basso", P204F: "Impianto AdBlue: prestazioni", P20E8: "Pressione AdBlue troppo bassa", P229F: "Sensore NOx 2: valori fuori campo", P2200: "Sensore NOx: circuito",
  U0001: "Rete CAN alta velocità: comunicazione", U0073: "Rete CAN: bus spento", U0100: "Nessuna comunicazione con la centralina motore", U0101: "Nessuna comunicazione con la centralina cambio", U0121: "Nessuna comunicazione con ABS", U0155: "Nessuna comunicazione con il quadro strumenti",
};
const FAMILY: Record<string, string> = { P: "Motore e trasmissione", C: "Telaio (freni, sterzo, sospensioni)", B: "Carrozzeria e abitacolo", U: "Rete di comunicazione tra centraline" };
export function dtcInfo(code: string): { code: string; text: string; known: boolean } {
  const known = DTC[code];
  const maker = code[1] === "1" || code[1] === "3";
  return { code, known: !!known, text: known ?? `${FAMILY[code[0]] ?? "Codice"} · ${maker ? "codice specifico del costruttore" : "codice generico"}: chiedi a Diesel AI` };
}
