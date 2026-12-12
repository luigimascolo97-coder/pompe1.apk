// Banca dati dei trattori e mezzi agricoli sul telefono: modelli più diffusi già caricati + mezzi salvati da te.

import { storage } from "@/src/utils/storage";

export interface Tractor {
  id: string;
  name: string; // modello (es. Fiat 880 DT)
  plate: string; // targa o matricola
  pump: string; // pompa / impianto iniezione
  notes: string;
  uses: number;
  seed?: boolean;
}

const KEY = "tractors_v1";

// modelli diffusi (marca + modello/serie, con l'impianto tipico quando noto)
const SEED: [string, string][] = [
  ["Fiat 450", "Bosch in linea"], ["Fiat 480", "Bosch in linea"], ["Fiat 500", "Bosch in linea"], ["Fiat 540", "Bosch in linea"], ["Fiat 640", "Bosch in linea"],
  ["Fiat 780", "Bosch in linea"], ["Fiat 880", "Bosch in linea"], ["Fiat 1000", "Bosch in linea"], ["Fiat 80-90", "Bosch VE"], ["Fiat 70-66", "Bosch VE"],
  ["FiatAgri 60-90", "Bosch VE"], ["FiatAgri 80-90", "Bosch in linea"], ["FiatAgri 90-90", "Bosch in linea"], ["FiatAgri 100-90", "Bosch in linea"], ["Fiat 55-66", "Bosch VE"],
  ["New Holland TD5", "Bosch VE"], ["New Holland TL", "Bosch VE"], ["New Holland TS", "Bosch VP44"], ["New Holland TM", "Bosch VP44"], ["New Holland T4", "Common rail"],
  ["New Holland T5", "Common rail"], ["New Holland T6", "Common rail"], ["New Holland T7", "Common rail"], ["New Holland TN", "Bosch VE"],
  ["Landini 6500", "Bosch in linea"], ["Landini 8500", "Bosch in linea"], ["Landini Rex", "Common rail"], ["Landini Mistral", "Bosch VE"], ["Landini Globus", "Bosch VE"],
  ["Landini Powerfarm", "Bosch VE"], ["Landini Legend", "Bosch in linea"], ["Landini 5000", "Bosch VE"],
  ["Same Explorer", "Bosch in linea"], ["Same Frutteto", "Bosch in linea"], ["Same Argon", "Bosch VE"], ["Same Dorado", "Bosch VE"], ["Same Virtus", "Common rail"],
  ["Same Leopard", "Bosch in linea"], ["Same Centauro", "Bosch in linea"], ["Same Minitauro", "Bosch in linea"], ["Same Iron", "Common rail"],
  ["Lamborghini R3", "Bosch in linea"], ["Lamborghini R4", "Bosch in linea"], ["Lamborghini Premium", "Bosch in linea"], ["Lamborghini Sprint", "Bosch VE"], ["Lamborghini Crono", "Bosch VE"],
  ["Lamborghini Nitro", "Common rail"], ["Lamborghini Spark", "Common rail"],
  ["Deutz-Fahr Agrotron", "Iniettore-pompa / Common rail"], ["Deutz-Fahr Agroplus", "Bosch in linea"], ["Deutz-Fahr Agrofarm", "Bosch in linea"], ["Deutz-Fahr Agrolux", "Bosch in linea"],
  ["Deutz-Fahr 5G", "Common rail"], ["Deutz-Fahr 6", "Common rail"], ["Deutz DX", "Bosch in linea"], ["Deutz D 6206", "Bosch in linea"],
  ["John Deere 6200", "Stanadyne"], ["John Deere 6300", "Stanadyne"], ["John Deere 6400", "Bosch VP44 / Stanadyne"], ["John Deere 6600", "Stanadyne"], ["John Deere 3050", "Bosch in linea"],
  ["John Deere 5M", "Common rail"], ["John Deere 6M", "Common rail"], ["John Deere 6R", "Common rail"], ["John Deere 5R", "Common rail"],
  ["Massey Ferguson 135", "CAV / Lucas DPA"], ["Massey Ferguson 165", "CAV / Lucas DPA"], ["Massey Ferguson 240", "Lucas DPA"], ["Massey Ferguson 365", "Lucas DPA"],
  ["Massey Ferguson 390", "Lucas DPA"], ["Massey Ferguson 4255", "Lucas / Delphi"], ["Massey Ferguson 5455", "Delphi"], ["Massey Ferguson 6290", "Bosch VE"], ["Massey Ferguson 5700", "Common rail"],
  ["Case IH JX", "Bosch VE"], ["Case IH Maxxum", "Bosch VP44 / Common rail"], ["Case IH Puma", "Common rail"], ["Case IH Farmall", "Common rail"], ["Case IH 844", "Bosch in linea"],
  ["Kubota B", "Denso / Zexel"], ["Kubota L", "Denso / Zexel"], ["Kubota M", "Denso"], ["Kubota M7", "Common rail Denso"],
  ["Antonio Carraro Tigre", "Bosch VE"], ["Antonio Carraro TTR", "Bosch VE"], ["Antonio Carraro SRX", "Common rail"], ["Antonio Carraro TRX", "Bosch VE"], ["Antonio Carraro Ergit", "Bosch VE"],
  ["BCS Vithar", "Bosch VE"], ["BCS Invictus", "Bosch VE"], ["BCS Volcan", "Common rail"], ["BCS Valiant", "Bosch VE"],
  ["Goldoni Star", "Bosch VE"], ["Goldoni Euro", "Bosch VE"], ["Pasquali Orion", "Bosch VE"], ["Valtra N", "Common rail"], ["Valtra A", "Bosch in linea"],
  ["Claas Arion", "Common rail"], ["Claas Axos", "Common rail"], ["Renault Ares", "Bosch VP44"], ["Ford 5000", "CAV / Simms"], ["Ford 7610", "Bosch VE"],
  ["Zetor Proxima", "Bosch in linea"], ["McCormick X", "Common rail"], ["Valpadana 6000", "Bosch in linea"], ["Motore VM", "Bosch VE"], ["Motore Lombardini", "Pompette singole"],
  ["Motore Perkins", "Lucas / Delphi DP"], ["Motore Iveco Aifo 8045", "Bosch VE"], ["Motore Deutz 1013", "Pompe singole PLD"],
  // --- ampliamento v3.3 (aggiunti in coda: gli id dei modelli già presenti non cambiano) ---
  // Bosch in linea
  ["Fiat 215", "Bosch in linea"], ["Fiat 250", "Bosch in linea"], ["Fiat 315", "Bosch in linea"], ["Fiat 415", "Bosch in linea"], ["Fiat 420", "Bosch in linea"], ["Fiat 445", "Bosch in linea"],
  ["Fiat 466", "Bosch in linea"], ["Fiat 470", "Bosch in linea"], ["Fiat 566", "Bosch in linea"], ["Fiat 570", "Bosch in linea"], ["Fiat 580", "Bosch in linea"], ["Fiat 600", "Bosch in linea"],
  ["Fiat 666", "Bosch in linea"], ["Fiat 680", "Bosch in linea"], ["Fiat 766", "Bosch in linea"], ["Fiat 850", "Bosch in linea"], ["Fiat 980", "Bosch in linea"], ["Fiat 1180", "Bosch in linea"],
  ["Fiat 1280", "Bosch in linea"], ["Fiat 1300", "Bosch in linea"], ["Fiat 1380", "Bosch in linea"], ["Fiat 1580", "Bosch in linea"], ["Fiat 1880", "Bosch in linea"], ["Fiat 110-90", "Bosch in linea"],
  ["Fiat 115-90", "Bosch in linea"], ["Fiat 130-90", "Bosch in linea"], ["Fiat 140-90", "Bosch in linea"], ["Fiat 160-90", "Bosch in linea"], ["Fiat 180-90", "Bosch in linea"], ["Fiat 605 C cingolato", "Bosch in linea"],
  ["Fiat 505 C cingolato", "Bosch in linea"], ["Fiat 455 C cingolato", "Bosch in linea"], ["Fiat 70-65 cingolato", "Bosch in linea"], ["Fiat 80-65 cingolato", "Bosch in linea"], ["Fiat 955 C cingolato", "Bosch in linea"], ["New Holland 110-90", "Bosch in linea"],
  ["Same Corsaro", "Bosch in linea"], ["Same Saturno", "Bosch in linea"], ["Same Falcon", "Bosch in linea"], ["Same Delfino", "Bosch in linea"], ["Same Panther", "Bosch in linea"], ["Same Tiger", "Bosch in linea"],
  ["Same Drago", "Bosch in linea"], ["Same Buffalo", "Bosch in linea"], ["Same Laser", "Bosch in linea"], ["Same Antares", "Bosch in linea"], ["Same Titan", "Bosch in linea"], ["Same Solar", "Bosch in linea"],
  ["Same Condor", "Bosch in linea"], ["Same Aurora", "Bosch in linea"], ["Same Italia", "Bosch in linea"], ["Same Vigneron", "Bosch in linea"], ["Same Taurus", "Bosch in linea"], ["Same Trident", "Bosch in linea"],
  ["Lamborghini 503", "Bosch in linea"], ["Lamborghini 603", "Bosch in linea"], ["Lamborghini 654", "Bosch in linea"], ["Lamborghini 674", "Bosch in linea"], ["Lamborghini 774", "Bosch in linea"], ["Lamborghini 874", "Bosch in linea"],
  ["Lamborghini 956", "Bosch in linea"], ["Lamborghini 1106", "Bosch in linea"], ["Lamborghini 1306", "Bosch in linea"], ["Lamborghini Formula", "Bosch in linea"], ["Lamborghini Racing", "Bosch in linea"], ["Lamborghini Grand Prix", "Bosch in linea"],
  ["Lamborghini R2", "Bosch in linea"], ["Lamborghini C cingolato", "Bosch in linea"], ["Landini 5500", "Bosch in linea"], ["Landini 6000", "Bosch in linea"], ["Landini 7000", "Bosch in linea"], ["Landini 7500", "Bosch in linea"],
  ["Landini 8000", "Bosch in linea"], ["Landini 8550", "Bosch in linea"], ["Landini 9500", "Bosch in linea"], ["Landini 10000", "Bosch in linea"], ["Landini 12500", "Bosch in linea"], ["Landini 14500", "Bosch in linea"],
  ["Landini Blizzard", "Bosch in linea"], ["Landini Trekker cingolato", "Bosch in linea"], ["Landini Advantage", "Bosch in linea"], ["Landini Evolution", "Bosch in linea"], ["Deutz D 4006", "Bosch in linea"], ["Deutz D 5206", "Bosch in linea"],
  ["Deutz D 6806", "Bosch in linea"], ["Deutz D 7206", "Bosch in linea"], ["Deutz DX 85", "Bosch in linea"], ["Deutz DX 110", "Bosch in linea"], ["Deutz-Fahr Agroxtra", "Bosch in linea"], ["Deutz-Fahr Agroprima", "Bosch in linea"],
  ["Deutz-Fahr Agrostar", "Bosch in linea"], ["Deutz-Fahr Agrokid", "Bosch in linea"], ["Deutz-Fahr Agrocompact", "Bosch in linea"], ["Hürlimann H", "Bosch in linea"], ["Hürlimann XA", "Bosch in linea"], ["Hürlimann XT", "Bosch in linea"],
  ["Hürlimann Prince", "Bosch in linea"], ["Zetor 5211", "Bosch in linea"], ["Zetor 6211", "Bosch in linea"], ["Zetor 7211", "Bosch in linea"], ["Zetor 7745", "Bosch in linea"], ["Zetor Forterra", "Bosch in linea"],
  ["Zetor Major", "Bosch in linea"], ["Ursus C-360", "Bosch in linea"], ["Belarus MTZ 82", "Bosch in linea"], ["Steyr 8075", "Bosch in linea"], ["Steyr 9094", "Bosch in linea"], ["Fendt Farmer 300", "Bosch in linea"],
  ["Fendt Favorit 500", "Bosch in linea"], ["Fendt 200 V", "Bosch in linea"], ["Carraro 450", "Bosch in linea"], ["Carraro Agriplus", "Bosch in linea"], ["Valpadana 4000", "Bosch in linea"], ["Valpadana 9000", "Bosch in linea"],
  ["Agrifull Toselli", "Bosch in linea"], ["Agrifull 80", "Bosch in linea"], ["Lamborghini Agile", "Bosch in linea"],
  // Bosch VE
  ["Fiat 45-66", "Bosch VE"], ["Fiat 50-66", "Bosch VE"], ["Fiat 60-66", "Bosch VE"], ["Fiat 65-66", "Bosch VE"], ["Fiat 80-66", "Bosch VE"], ["Fiat 55-76", "Bosch VE"],
  ["Fiat 60-76", "Bosch VE"], ["Fiat 62-86", "Bosch VE"], ["Fiat 72-86", "Bosch VE"], ["Fiat 82-86", "Bosch VE"], ["Fiat 65-90", "Bosch VE"], ["Fiat 70-90", "Bosch VE"],
  ["Fiat 85-90", "Bosch VE"], ["Fiat 60-56", "Bosch VE"], ["Fiat 65-56", "Bosch VE"], ["Fiat 55-86 Frutteto", "Bosch VE"], ["Fiat 82-93", "Bosch VE"], ["Fiat 72-93", "Bosch VE"],
  ["Fiat 65-93", "Bosch VE"], ["Fiat 88-94", "Bosch VE"], ["Fiat 72-94", "Bosch VE"], ["Fiat 82-94", "Bosch VE"], ["Fiat 88-93", "Bosch VE"], ["Fiat 55-85 cingolato", "Bosch VE"],
  ["Fiat 72-85 cingolato", "Bosch VE"], ["Fiat 82-85 cingolato", "Bosch VE"], ["Fiat 88-85 cingolato", "Bosch VE"], ["Fiat 100-55 cingolato", "Bosch VE"], ["New Holland L60", "Bosch VE"], ["New Holland L65", "Bosch VE"],
  ["New Holland L75", "Bosch VE"], ["New Holland L85", "Bosch VE"], ["New Holland L95", "Bosch VE"], ["New Holland M100", "Bosch VE"], ["New Holland M115", "Bosch VE"], ["New Holland M135", "Bosch VE"],
  ["New Holland M160", "Bosch VE"], ["New Holland TNF", "Bosch VE"], ["New Holland TNV", "Bosch VE"], ["New Holland TND", "Bosch VE"], ["New Holland TNS", "Bosch VE"], ["New Holland TK cingolato", "Bosch VE"],
  ["New Holland TD", "Bosch VE"], ["New Holland TT", "Bosch VE"], ["New Holland TL-A", "Bosch VE"], ["New Holland TS-A", "Bosch VE"], ["New Holland 35-66", "Bosch VE"], ["New Holland 62-86", "Bosch VE"],
  ["Case IH JXU", "Bosch VE"], ["Case IH JXC", "Bosch VE"], ["Case IH Quantum", "Bosch VE"], ["Case IH CS", "Bosch VE"], ["Case IH CX", "Bosch VE"], ["Case IH MX", "Bosch VE"],
  ["Case IH 4230", "Bosch VE"], ["Landini Vision", "Bosch VE"], ["Landini Alpine", "Bosch VE"], ["Landini Ghibli", "Bosch VE"], ["Landini Atlantis", "Bosch VE"], ["Landini Technofarm", "Bosch VE"],
  ["Landini Trekker", "Bosch VE"], ["Landini Discovery", "Bosch VE"], ["Landini 5H", "Bosch VE"], ["Landini 4D", "Bosch VE"], ["McCormick CX", "Bosch VE"], ["McCormick MC", "Bosch VE"],
  ["McCormick C-Max", "Bosch VE"], ["McCormick T-Max", "Bosch VE"], ["McCormick GM", "Bosch VE"], ["Massey Ferguson 3050", "Bosch VE"], ["Massey Ferguson 3065", "Bosch VE"], ["Massey Ferguson 3120", "Bosch VE"],
  ["Massey Ferguson 6150", "Bosch VE"], ["Massey Ferguson 6180", "Bosch VE"], ["Massey Ferguson 4345", "Bosch VE"], ["Massey Ferguson 2430", "Bosch VE"], ["Massey Ferguson 3435", "Bosch VE"], ["Same Silver", "Bosch VE"],
  ["Same Rubin", "Bosch VE"], ["Same Golden", "Bosch VE"], ["Same Solaris", "Bosch VE"], ["Same Tiger 75", "Bosch VE"], ["Same Krypton cingolato", "Bosch VE"], ["Same Rock cingolato", "Bosch VE"],
  ["Lamborghini Champion", "Bosch VE"], ["Lamborghini Runner", "Bosch VE"], ["Lamborghini RF", "Bosch VE"], ["Lamborghini RS", "Bosch VE"], ["Lamborghini R6", "Bosch VE"], ["Deutz-Fahr Agrocompact F", "Bosch VE"],
  ["Deutz-Fahr Agroplus F", "Bosch VE"], ["Antonio Carraro Supertigre", "Bosch VE"], ["Antonio Carraro Tigrone", "Bosch VE"], ["Antonio Carraro Tigrecar", "Bosch VE"], ["Antonio Carraro TC", "Bosch VE"], ["Antonio Carraro TGF", "Bosch VE"],
  ["Antonio Carraro TN", "Bosch VE"], ["Antonio Carraro Mach 4", "Bosch VE"], ["Antonio Carraro Rondò", "Bosch VE"], ["BCS Volcan 750", "Bosch VE"], ["BCS Vivid", "Bosch VE"], ["BCS Victor", "Bosch VE"],
  ["Ferrari Cobram", "Bosch VE"], ["Ferrari Vega", "Bosch VE"], ["Ferrari Thor", "Bosch VE"], ["Ferrari Raptor", "Bosch VE"], ["Pasquali Eos", "Bosch VE"], ["Pasquali Ares", "Bosch VE"],
  ["Pasquali Siena", "Bosch VE"], ["Goldoni Maxter", "Bosch VE"], ["Goldoni Idea", "Bosch VE"], ["Goldoni Transcar", "Bosch VE"], ["Goldoni Energy", "Bosch VE"], ["Goldoni Quasar", "Bosch VE"],
  ["Goldoni Aster", "Bosch VE"], ["Goldoni Cluster", "Bosch VE"], ["Goldoni Compact", "Bosch VE"], ["Valpadana 1300", "Bosch VE"], ["Valpadana 3600", "Bosch VE"], ["Renault Ceres", "Bosch VE"],
  ["Renault Ergos", "Bosch VE"], ["Renault Fructus", "Bosch VE"], ["Renault Dionis", "Bosch VE"], ["Claas Nectis", "Bosch VE"], ["Claas Celtis", "Bosch VE"], ["Claas Ares", "Bosch VE"],
  ["Fendt Farmer 200", "Bosch VE"], ["Fendt 300 Vario", "Bosch VE"], ["Steyr Kompakt", "Bosch VE"], ["Valtra 6400", "Bosch VE"], ["Valtra 8050", "Bosch VE"], ["Zetor Proxima Plus", "Bosch VE"],
  ["Yanmar YM", "Bosch VE"], ["Iseki TH", "Bosch VE"], ["Iseki TM", "Bosch VE"], ["Shibaura ST", "Bosch VE"], ["Mitsubishi MT", "Bosch VE"], ["Hinomoto", "Bosch VE"],
  // Bosch VP44
  ["New Holland TM 120", "Bosch VP44"], ["New Holland TM 140", "Bosch VP44"], ["New Holland TS 100", "Bosch VP44"], ["New Holland TS 115", "Bosch VP44"], ["Case IH MXM", "Bosch VP44"], ["Case IH MXU", "Bosch VP44"],
  ["Case IH CVX", "Bosch VP44"], ["Steyr 9100", "Bosch VP44"], ["Steyr CVT", "Bosch VP44"], ["Landini Legend TDI", "Bosch VP44"], ["Landini Starland", "Bosch VP44"], ["McCormick MTX", "Bosch VP44"],
  ["McCormick ZTX", "Bosch VP44"], ["Massey Ferguson 6260", "Bosch VP44"], ["Massey Ferguson 6270", "Bosch VP44"], ["Massey Ferguson 6280", "Bosch VP44"], ["Massey Ferguson 8220", "Bosch VP44"], ["Renault Ares 600", "Bosch VP44"],
  ["Renault Atles", "Bosch VP44"], ["Claas Ares 600", "Bosch VP44"], ["John Deere 6010", "Bosch VP44"], ["John Deere 6110", "Bosch VP44"], ["John Deere 6210", "Bosch VP44"], ["John Deere 6310", "Bosch VP44"],
  ["John Deere 6410", "Bosch VP44"], ["Fendt 700 Vario", "Bosch VP44"], ["Fendt Favorit 700", "Bosch VP44"],
  // Stanadyne
  ["John Deere 1640", "Stanadyne"], ["John Deere 2040", "Stanadyne"], ["John Deere 2140", "Stanadyne"], ["John Deere 2650", "Stanadyne"], ["John Deere 2850", "Stanadyne"], ["John Deere 3350", "Stanadyne"],
  ["John Deere 3650", "Stanadyne"], ["John Deere 5300", "Stanadyne"], ["John Deere 5400", "Stanadyne"], ["John Deere 5500", "Stanadyne"], ["John Deere 5310", "Stanadyne"], ["John Deere 5410", "Stanadyne"],
  ["John Deere 5510", "Stanadyne"], ["John Deere 6100", "Stanadyne"], ["John Deere 6506", "Stanadyne"], ["John Deere 6800", "Stanadyne"], ["John Deere 6900", "Stanadyne"], ["John Deere 5020", "Stanadyne"],
  ["John Deere 5015 serie", "Stanadyne"],
  // CAV / Lucas DPA
  ["Massey Ferguson 35", "CAV / Lucas DPA"], ["Massey Ferguson 65", "CAV / Lucas DPA"], ["Massey Ferguson 148", "CAV / Lucas DPA"], ["Massey Ferguson 158", "CAV / Lucas DPA"], ["Massey Ferguson 168", "CAV / Lucas DPA"], ["Massey Ferguson 174", "CAV / Lucas DPA"],
  ["Massey Ferguson 184", "CAV / Lucas DPA"], ["Massey Ferguson 188", "CAV / Lucas DPA"], ["Massey Ferguson 194", "CAV / Lucas DPA"], ["Massey Ferguson 230", "CAV / Lucas DPA"], ["Massey Ferguson 250", "CAV / Lucas DPA"], ["Massey Ferguson 254", "CAV / Lucas DPA"],
  ["Massey Ferguson 274", "CAV / Lucas DPA"], ["Massey Ferguson 275", "CAV / Lucas DPA"], ["Massey Ferguson 290", "CAV / Lucas DPA"], ["Massey Ferguson 294", "CAV / Lucas DPA"], ["Massey Ferguson 354", "CAV / Lucas DPA"], ["Massey Ferguson 362", "CAV / Lucas DPA"],
  ["Massey Ferguson 374", "CAV / Lucas DPA"], ["Massey Ferguson 375", "CAV / Lucas DPA"], ["Massey Ferguson 384", "CAV / Lucas DPA"], ["Massey Ferguson 394", "CAV / Lucas DPA"], ["Massey Ferguson 396", "CAV / Lucas DPA"], ["Massey Ferguson 399", "CAV / Lucas DPA"],
  ["Massey Ferguson 590", "CAV / Lucas DPA"], ["Massey Ferguson 595", "CAV / Lucas DPA"], ["Massey Ferguson 698", "CAV / Lucas DPA"], ["Landini 5830", "CAV / Lucas DPA"], ["Landini 6830", "CAV / Lucas DPA"], ["Landini 7830", "CAV / Lucas DPA"],
  ["Landini 8830", "CAV / Lucas DPA"], ["Landini 5860", "CAV / Lucas DPA"], ["Landini 6860", "CAV / Lucas DPA"], ["Landini 7860", "CAV / Lucas DPA"], ["Landini 8860", "CAV / Lucas DPA"], ["Landini 9880", "CAV / Lucas DPA"],
  ["Landini R 4500", "CAV / Lucas DPA"], ["Landini R 6000", "CAV / Lucas DPA"], ["Landini R 7000", "CAV / Lucas DPA"], ["Landini C 4500 cingolato", "CAV / Lucas DPA"], ["Landini C 5000 cingolato", "CAV / Lucas DPA"], ["Landini C 6500 cingolato", "CAV / Lucas DPA"],
  ["Ford 2000", "CAV / Lucas DPA"], ["Ford 3000", "CAV / Lucas DPA"], ["Ford 4000", "CAV / Lucas DPA"], ["Ford 4600", "CAV / Lucas DPA"], ["Ford 5600", "CAV / Lucas DPA"], ["Ford 6600", "CAV / Lucas DPA"],
  ["Ford 6610", "CAV / Lucas DPA"], ["Ford 7000", "CAV / Lucas DPA"], ["Ford 7600", "CAV / Lucas DPA"], ["Ford 7700", "CAV / Lucas DPA"], ["Ford 7710", "CAV / Lucas DPA"], ["Ford 8210", "CAV / Lucas DPA"],
  ["Ford 4610", "CAV / Lucas DPA"], ["Ford 5610", "CAV / Lucas DPA"], ["Ford 3910", "CAV / Lucas DPA"], ["Ford 4110", "CAV / Lucas DPA"], ["David Brown 990", "CAV / Lucas DPA"], ["David Brown 1210", "CAV / Lucas DPA"],
  ["Leyland 262", "CAV / Lucas DPA"], ["Nuffield", "CAV / Lucas DPA"], ["International 574", "CAV / Lucas DPA"], ["International 684", "CAV / Lucas DPA"], ["International 784", "CAV / Lucas DPA"], ["International 884", "CAV / Lucas DPA"],
  ["Case 1394", "CAV / Lucas DPA"], ["Case 1494", "CAV / Lucas DPA"], ["Volvo BM 650", "CAV / Lucas DPA"], ["JCB 3CX", "CAV / Lucas DPA"], ["Motore Perkins 4.236", "CAV / Lucas DPA"], ["Motore Perkins 4.248", "CAV / Lucas DPA"],
  ["Motore Perkins 3.152", "CAV / Lucas DPA"], ["Motore Perkins 1004", "CAV / Lucas DPA"], ["Motore Perkins A4.212", "CAV / Lucas DPA"],
  // Delphi DP210 / DP310
  ["Massey Ferguson 5425", "Delphi DP210 / DP310"], ["Massey Ferguson 5435", "Delphi DP210 / DP310"], ["Massey Ferguson 5445", "Delphi DP210 / DP310"], ["Massey Ferguson 5465", "Delphi DP210 / DP310"], ["Massey Ferguson 4235", "Delphi DP210 / DP310"], ["Massey Ferguson 4245", "Delphi DP210 / DP310"],
  ["Massey Ferguson 4270", "Delphi DP210 / DP310"], ["Massey Ferguson 3625", "Delphi DP210 / DP310"], ["Massey Ferguson 3645", "Delphi DP210 / DP310"], ["Landini Powerfarm 60", "Delphi DP210 / DP310"], ["Landini Powerfarm 85", "Delphi DP210 / DP310"], ["Landini Powerfarm 105", "Delphi DP210 / DP310"],
  ["Landini Rex 65", "Delphi DP210 / DP310"], ["Landini Rex 85", "Delphi DP210 / DP310"], ["Landini Mythos", "Delphi DP210 / DP310"], ["Landini Mistral 40", "Delphi DP210 / DP310"], ["McCormick F", "Delphi DP210 / DP310"], ["McCormick V", "Delphi DP210 / DP310"],
  ["McCormick CX 105", "Delphi DP210 / DP310"], ["McCormick C 85", "Delphi DP210 / DP310"], ["JCB Fastrac", "Delphi DP210 / DP310"], ["JCB Loadall", "Delphi DP210 / DP310"], ["Manitou MLT", "Delphi DP210 / DP310"], ["Merlo P", "Delphi DP210 / DP310"],
  ["Motore Perkins 1104", "Delphi DP210 / DP310"], ["Motore Perkins 1103", "Delphi DP210 / DP310"], ["Claas Axos 300", "Delphi DP210 / DP310"],
  // Common rail
  ["New Holland T4 F", "Common rail"], ["New Holland T4 N", "Common rail"], ["New Holland T4 V", "Common rail"], ["New Holland T4.75", "Common rail"], ["New Holland T4.95", "Common rail"], ["New Holland T5.105", "Common rail"],
  ["New Holland T5.115", "Common rail"], ["New Holland T5 Utility", "Common rail"], ["New Holland T6.140", "Common rail"], ["New Holland T6.180", "Common rail"], ["New Holland T7.210", "Common rail"], ["New Holland T7.270", "Common rail"],
  ["New Holland T8", "Common rail"], ["New Holland T9", "Common rail"], ["New Holland T3", "Common rail"], ["New Holland T4000", "Common rail"], ["New Holland T5000", "Common rail"], ["New Holland T6000", "Common rail"],
  ["New Holland T7000", "Common rail"], ["New Holland TK4 cingolato", "Common rail"], ["New Holland Boomer", "Common rail"], ["Case IH Quantum F", "Common rail"], ["Case IH Quantum V", "Common rail"], ["Case IH Luxxum", "Common rail"],
  ["Case IH Vestrum", "Common rail"], ["Case IH Optum", "Common rail"], ["Case IH Magnum", "Common rail"], ["Case IH Farmall A", "Common rail"], ["Case IH Farmall C", "Common rail"], ["Case IH Farmall U", "Common rail"],
  ["Steyr Multi", "Common rail"], ["Steyr Profi", "Common rail"], ["Steyr Kompakt S", "Common rail"], ["John Deere 5E", "Common rail"], ["John Deere 5G", "Common rail"], ["John Deere 5GF", "Common rail"],
  ["John Deere 5GV", "Common rail"], ["John Deere 5GL", "Common rail"], ["John Deere 6020", "Common rail"], ["John Deere 6120", "Common rail"], ["John Deere 6220", "Common rail"], ["John Deere 6320", "Common rail"],
  ["John Deere 6420", "Common rail"], ["John Deere 6520", "Common rail"], ["John Deere 6620", "Common rail"], ["John Deere 6820", "Common rail"], ["John Deere 6920", "Common rail"], ["John Deere 6030", "Common rail"],
  ["John Deere 6130", "Common rail"], ["John Deere 6230", "Common rail"], ["John Deere 6330", "Common rail"], ["John Deere 6430", "Common rail"], ["John Deere 6530", "Common rail"], ["John Deere 6630", "Common rail"],
  ["John Deere 6830", "Common rail"], ["John Deere 6930", "Common rail"], ["John Deere 7R", "Common rail"], ["John Deere 8R", "Common rail"], ["Massey Ferguson 3600", "Common rail"], ["Massey Ferguson 3700", "Common rail"],
  ["Massey Ferguson 4700", "Common rail"], ["Massey Ferguson 5400", "Common rail"], ["Massey Ferguson 5600", "Common rail"], ["Massey Ferguson 5S", "Common rail"], ["Massey Ferguson 6400", "Common rail"], ["Massey Ferguson 6600", "Common rail"],
  ["Massey Ferguson 6700", "Common rail"], ["Massey Ferguson 6S", "Common rail"], ["Massey Ferguson 7600", "Common rail"], ["Massey Ferguson 7700", "Common rail"], ["Massey Ferguson 7S", "Common rail"], ["Massey Ferguson 8S", "Common rail"],
  ["Fendt 200 Vario", "Common rail"], ["Fendt 300 Vario S4", "Common rail"], ["Fendt 500 Vario", "Common rail"], ["Fendt 700 Vario S4", "Common rail"], ["Fendt 800 Vario", "Common rail"], ["Fendt 900 Vario", "Common rail"],
  ["Fendt 1000 Vario", "Common rail"], ["Valtra A4", "Common rail"], ["Valtra G", "Common rail"], ["Valtra T", "Common rail"], ["Valtra S", "Common rail"], ["Valtra F", "Common rail"],
  ["Claas Elios", "Common rail"], ["Claas Atos", "Common rail"], ["Claas Nexos", "Common rail"], ["Claas Arion 400", "Common rail"], ["Claas Arion 500", "Common rail"], ["Claas Arion 600", "Common rail"],
  ["Claas Axion", "Common rail"], ["Claas Xerion", "Common rail"], ["Deutz-Fahr 5D", "Common rail"], ["Deutz-Fahr 5DF", "Common rail"], ["Deutz-Fahr 5DS", "Common rail"], ["Deutz-Fahr 5DV", "Common rail"],
  ["Deutz-Fahr 5105", "Common rail"], ["Deutz-Fahr 5115", "Common rail"], ["Deutz-Fahr 5125", "Common rail"], ["Deutz-Fahr 6C", "Common rail"], ["Deutz-Fahr 6G", "Common rail"], ["Deutz-Fahr 6 TTV", "Common rail"],
  ["Deutz-Fahr 7 TTV", "Common rail"], ["Deutz-Fahr 8 TTV", "Common rail"], ["Deutz-Fahr 9 TTV", "Common rail"], ["Deutz-Fahr Agrotron K", "Common rail"], ["Deutz-Fahr Agrotron M", "Common rail"], ["Deutz-Fahr Agrotron TTV", "Common rail"],
  ["Deutz-Fahr Agrotron X", "Common rail"], ["Deutz-Fahr Agrofarm TTV", "Common rail"], ["Deutz-Fahr Agroplus S", "Common rail"], ["Same Frutteto S", "Common rail"], ["Same Frutteto CVT", "Common rail"], ["Same Explorer 3", "Common rail"],
  ["Same Dorado Natural", "Common rail"], ["Same Argon 3", "Common rail"], ["Same Delfino 2", "Common rail"], ["Same Solaris 2", "Common rail"], ["Same Tiger 2", "Common rail"], ["Same Krypton 3", "Common rail"],
  ["Same Fortis", "Common rail"], ["Same Audax", "Common rail"], ["Same Diamond", "Common rail"], ["Lamborghini Strike", "Common rail"], ["Lamborghini Mach", "Common rail"], ["Lamborghini Spire", "Common rail"],
  ["Lamborghini Crono 2", "Common rail"], ["Lamborghini RF Trend", "Common rail"], ["Hürlimann XB", "Common rail"], ["Hürlimann XM", "Common rail"], ["Hürlimann XL", "Common rail"], ["Landini Serie 2", "Common rail"],
  ["Landini Serie 4", "Common rail"], ["Landini Serie 5", "Common rail"], ["Landini Serie 6", "Common rail"], ["Landini Serie 7", "Common rail"], ["Landini Rex 3", "Common rail"], ["Landini Rex 4", "Common rail"],
  ["Landini Mistral 2", "Common rail"], ["Landini Trekker 4", "Common rail"], ["Landini Powermondial", "Common rail"], ["Landini Landpower", "Common rail"], ["McCormick X2", "Common rail"], ["McCormick X4", "Common rail"],
  ["McCormick X5", "Common rail"], ["McCormick X6", "Common rail"], ["McCormick X7", "Common rail"], ["McCormick X8", "Common rail"], ["McCormick XTX", "Common rail"], ["McCormick TTX", "Common rail"],
  ["Kubota M4", "Common rail"], ["Kubota M5", "Common rail"], ["Kubota M6", "Common rail"], ["Kubota M8", "Common rail"], ["Kubota MGX", "Common rail"], ["Kubota L1", "Common rail"],
  ["Kubota L2", "Common rail"], ["Kubota ME", "Common rail"], ["Antonio Carraro TRG", "Common rail"], ["Antonio Carraro TGF 10900", "Common rail"], ["Antonio Carraro Tony", "Common rail"], ["Antonio Carraro Mach 2", "Common rail"],
  ["Antonio Carraro SN", "Common rail"], ["Antonio Carraro SP", "Common rail"], ["BCS Spirit", "Common rail"], ["BCS Sky Jump", "Common rail"], ["BCS Vithar L80", "Common rail"], ["Ferrari Vega 95", "Common rail"],
  ["Ferrari Cromo", "Common rail"], ["Pasquali Mars", "Common rail"], ["Goldoni S", "Common rail"], ["Goldoni E", "Common rail"], ["Goldoni Q", "Common rail"], ["Zetor Crystal", "Common rail"],
  ["Zetor Utilix", "Common rail"], ["Zetor Hortus", "Common rail"], ["Arbos 5000", "Common rail"], ["Arbos 2000", "Common rail"], ["Kioti RX", "Common rail"], ["Kioti DK", "Common rail"],
  ["Solis 50", "Common rail"], ["Solis 90", "Common rail"], ["Mahindra 6000", "Common rail"], ["Lovol M", "Common rail"], ["Tym T", "Common rail"], ["Yanmar YT", "Common rail"],
  ["Iseki TG", "Common rail"], ["Iseki TLE", "Common rail"], ["JCB Fastrac 4000", "Common rail"], ["Merlo Turbofarmer", "Common rail"], ["Manitou MLT NewAg", "Common rail"], ["Dieci Agri", "Common rail"],
  ["Faresin", "Common rail"], ["Bobcat TL", "Common rail"], ["Motore FPT F5", "Common rail"], ["Motore FPT NEF", "Common rail"], ["Motore FPT F36", "Common rail"], ["Motore Deutz TCD 3.6", "Common rail"],
  ["Motore Deutz TCD 4.1", "Common rail"], ["Motore Deutz TCD 6.1", "Common rail"], ["Motore Kohler KDI", "Common rail"], ["Motore Perkins 854", "Common rail"], ["Motore Perkins 1204", "Common rail"], ["Motore Yanmar 4TNV", "Common rail"],
  ["Motore Kubota V3800", "Common rail"], ["Motore Sisu / AGCO Power", "Common rail"], ["Motore John Deere PowerTech", "Common rail"], ["Motore VM R754", "Common rail"], ["Motore Doosan D24", "Common rail"],
  // Iniettore-pompa / pompe singole PLD
  ["Deutz-Fahr Agrotron 80", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrotron 90", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrotron 100", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrotron 105", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrotron 110", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrotron 120", "Iniettore-pompa / pompe singole PLD"],
  ["Deutz-Fahr Agrotron 135", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrotron 150", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrotron 165", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrotron MK3", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrofarm 410", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agrofarm 420", "Iniettore-pompa / pompe singole PLD"],
  ["Deutz-Fahr Agrofarm 430", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agroplus 310", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agroplus 320", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agroplus 410", "Iniettore-pompa / pompe singole PLD"], ["Deutz-Fahr Agroplus 420", "Iniettore-pompa / pompe singole PLD"], ["Same Iron 100", "Iniettore-pompa / pompe singole PLD"],
  ["Same Iron 130", "Iniettore-pompa / pompe singole PLD"], ["Same Iron 160", "Iniettore-pompa / pompe singole PLD"], ["Same Silver 100.4", "Iniettore-pompa / pompe singole PLD"], ["Same Silver 110", "Iniettore-pompa / pompe singole PLD"], ["Same Silver 130", "Iniettore-pompa / pompe singole PLD"], ["Same Rubin 150", "Iniettore-pompa / pompe singole PLD"],
  ["Same Diamond 230", "Iniettore-pompa / pompe singole PLD"], ["Same Explorer 85", "Iniettore-pompa / pompe singole PLD"], ["Same Explorer 95", "Iniettore-pompa / pompe singole PLD"], ["Same Explorer 105", "Iniettore-pompa / pompe singole PLD"], ["Same Dorado 70", "Iniettore-pompa / pompe singole PLD"], ["Same Dorado 86", "Iniettore-pompa / pompe singole PLD"],
  ["Same Frutteto 3", "Iniettore-pompa / pompe singole PLD"], ["Lamborghini R6.130", "Iniettore-pompa / pompe singole PLD"], ["Lamborghini R6.150", "Iniettore-pompa / pompe singole PLD"], ["Lamborghini R7", "Iniettore-pompa / pompe singole PLD"], ["Lamborghini R8", "Iniettore-pompa / pompe singole PLD"], ["Lamborghini R3 Evo", "Iniettore-pompa / pompe singole PLD"],
  ["Lamborghini R4.95", "Iniettore-pompa / pompe singole PLD"], ["Lamborghini Victory", "Iniettore-pompa / pompe singole PLD"], ["Hürlimann XA 90", "Iniettore-pompa / pompe singole PLD"], ["Hürlimann XT 110", "Iniettore-pompa / pompe singole PLD"], ["Hürlimann SX", "Iniettore-pompa / pompe singole PLD"], ["Fendt 400 Vario", "Iniettore-pompa / pompe singole PLD"],
  ["Fendt Farmer 400", "Iniettore-pompa / pompe singole PLD"], ["Motore Deutz 1012", "Iniettore-pompa / pompe singole PLD"], ["Motore Deutz 2012", "Iniettore-pompa / pompe singole PLD"], ["Motore Deutz 2013", "Iniettore-pompa / pompe singole PLD"], ["Motore SDF 1000.3", "Iniettore-pompa / pompe singole PLD"], ["Motore SDF 1000.4", "Iniettore-pompa / pompe singole PLD"],
  ["Motore SDF 1000.6", "Iniettore-pompa / pompe singole PLD"], ["Motore Lombardini LDW", "Iniettore-pompa / pompe singole PLD"], ["Motore Lombardini 11LD", "Iniettore-pompa / pompe singole PLD"], ["Motore Lombardini 9LD", "Iniettore-pompa / pompe singole PLD"], ["Motore Lombardini 15LD", "Iniettore-pompa / pompe singole PLD"], ["Motore Ruggerini RD", "Iniettore-pompa / pompe singole PLD"],
  ["Motore Slanzi", "Iniettore-pompa / pompe singole PLD"], ["Motore Hatz", "Iniettore-pompa / pompe singole PLD"], ["Motore Deutz 912", "Iniettore-pompa / pompe singole PLD"], ["Motore Deutz 913", "Iniettore-pompa / pompe singole PLD"], ["Motore Deutz 914", "Iniettore-pompa / pompe singole PLD"],
  // Denso / Zexel
  ["Kubota B1", "Denso / Zexel"], ["Kubota B2", "Denso / Zexel"], ["Kubota BX", "Denso / Zexel"], ["Kubota L3", "Denso / Zexel"], ["Kubota L4", "Denso / Zexel"], ["Kubota L5", "Denso / Zexel"],
  ["Kubota M5040", "Denso / Zexel"], ["Kubota M6040", "Denso / Zexel"], ["Kubota M7040", "Denso / Zexel"], ["Kubota M8540", "Denso / Zexel"], ["Kubota M9540", "Denso / Zexel"], ["Kubota M9960", "Denso / Zexel"],
  ["Kubota ST", "Denso / Zexel"], ["Kubota STW", "Denso / Zexel"], ["Kubota GL", "Denso / Zexel"], ["Yanmar F", "Denso / Zexel"], ["Yanmar FX", "Denso / Zexel"], ["Yanmar EF", "Denso / Zexel"],
  ["Iseki TA", "Denso / Zexel"], ["Iseki TS", "Denso / Zexel"], ["Iseki TU", "Denso / Zexel"], ["Iseki TX", "Denso / Zexel"], ["Mitsubishi D", "Denso / Zexel"], ["Shibaura SD", "Denso / Zexel"],
  ["Hinomoto C", "Denso / Zexel"], ["Hinomoto E", "Denso / Zexel"], ["Carraro Tigre 3200", "Denso / Zexel"], ["Motore Kubota D722", "Denso / Zexel"], ["Motore Kubota D1105", "Denso / Zexel"], ["Motore Kubota V1505", "Denso / Zexel"],
  ["Motore Kubota V2203", "Denso / Zexel"], ["Motore Kubota V2403", "Denso / Zexel"], ["Motore Yanmar 3TNV", "Denso / Zexel"], ["Motore Mitsubishi S4L", "Denso / Zexel"], ["Motore Isuzu 4LE", "Denso / Zexel"],
];

let cache: Tractor[] | null = null;

async function mine(): Promise<Tractor[]> {
  if (cache === null) cache = ((await storage.getItem(KEY, null as never)) as Tractor[] | null) ?? [];
  return cache;
}
async function save(list: Tractor[]) {
  cache = list;
  await storage.setItem(KEY, list as never);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// senza doppioni (vale il primo): l'id resta legato alla posizione nell'elenco
const seenNames = new Set<string>();
const seeded: Tractor[] = SEED.map(([name, pump], i) => ({ id: `seed-${i}`, name, plate: "", pump, notes: "", uses: 0, seed: true })).filter((t) => !seenNames.has(norm(t.name)) && !!seenNames.add(norm(t.name)));

export async function myTractors(): Promise<Tractor[]> {
  return [...(await mine())].sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
}

// suggerimenti mentre scrivi: bastano 2 lettere; prima i tuoi mezzi, poi i modelli più diffusi
export async function suggestTractors(q: string, limit = 6): Promise<Tractor[]> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (q.replace(/\s/g, "").length < 2) return [];
  const hay = (t: Tractor) => `${t.name} ${t.plate} ${t.pump}`.toLowerCase();
  const match = (t: Tractor) => words.every((w) => hay(t).includes(w));
  // prima i nomi in cui una parola inizia con le lettere scritte (es. "la" -> Landini, non "Holland")
  const starts = (t: Tractor) => words.every((w) => `${t.name} ${t.plate}`.toLowerCase().split(/[\s\-/()]+/).some((x) => x.startsWith(w)));
  const rank = (list: Tractor[]) => [...list.filter(starts), ...list.filter((t) => !starts(t))];
  const own = rank((await myTractors()).filter(match));
  const ownNames = new Set(own.map((t) => norm(t.name)));
  return [...own, ...rank(seeded.filter((t) => match(t) && !ownNames.has(norm(t.name))))].slice(0, limit);
}

export const tractorLabel = (t: Pick<Tractor, "name" | "plate">) => (t.plate ? `${t.name} (${t.plate})` : t.name);

// ogni mezzo scritto viene ricordato per la volta dopo
export async function rememberTractor(text: string, extra: Partial<Tractor> = {}): Promise<void> {
  const raw = text.trim();
  if (raw.length < 2) return;
  const m = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const name = (m ? m[1] : raw).trim();
  const plate = (m ? m[2] : extra.plate ?? "").trim();
  const list = [...(await mine())];
  const hit = list.find((t) => norm(t.name) === norm(name) && norm(t.plate) === norm(plate));
  if (hit) {
    hit.uses += 1;
    Object.assign(hit, { ...extra, name: hit.name, plate: hit.plate });
  } else {
    const seed = seeded.find((s) => norm(s.name) === norm(name));
    list.push({ id: `t-${Date.now().toString(36)}`, name, plate, pump: extra.pump ?? seed?.pump ?? "", notes: extra.notes ?? "", uses: 1 });
  }
  await save(list);
}

export async function upsertTractor(t: Omit<Tractor, "uses" | "id"> & { id?: string }): Promise<void> {
  const list = [...(await mine())];
  const i = t.id ? list.findIndex((x) => x.id === t.id) : -1;
  if (i >= 0) list[i] = { ...list[i], ...t, id: list[i].id };
  else list.push({ ...t, id: `t-${Date.now().toString(36)}`, uses: 0 });
  await save(list);
}

export async function deleteTractor(id: string): Promise<void> {
  await save((await mine()).filter((t) => t.id !== id));
}
