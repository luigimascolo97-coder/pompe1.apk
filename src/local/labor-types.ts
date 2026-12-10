// Voci di lavorazione base per la previsione dell'importo (salvate sul telefono, funzionano offline).

import { useEffect, useState } from "react";

import { storage } from "@/src/utils/storage";

export interface LaborType {
  id: string;
  name: string;
  price: number;
  builtin?: boolean;
}

const KEY = "labor_types_v1";
const DEFAULTS: LaborType[] = [
  { id: "pompa", name: "Revisione pompa", price: 280, builtin: true },
  { id: "iniettori", name: "Revisione iniettori", price: 150, builtin: true },
  { id: "ricambi", name: "Solo ricambi", price: 0, builtin: true },
];
const listeners = new Set<() => void>();
let cache: LaborType[] | null = null;

async function load(): Promise<LaborType[]> {
  if (cache === null) cache = ((await storage.getItem(KEY, null as never)) as LaborType[] | null) ?? DEFAULTS;
  return cache;
}

async function save(list: LaborType[]) {
  cache = list;
  await storage.setItem(KEY, list as never);
  listeners.forEach((l) => l());
}

export async function addLaborType(name: string, price: number): Promise<LaborType> {
  const list = await load();
  const same = list.find((t) => t.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (same) {
    await save(list.map((t) => (t.id === same.id ? { ...t, price } : t)));
    return { ...same, price };
  }
  const t: LaborType = { id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36), name: name.trim(), price };
  await save([...list, t]);
  return t;
}

export async function setLaborPrice(id: string, price: number): Promise<void> {
  await save((await load()).map((t) => (t.id === id ? { ...t, price } : t)));
}

export async function deleteLaborType(id: string): Promise<void> {
  await save((await load()).filter((t) => t.id !== id));
}

export async function updateLaborType(id: string, name: string, price: number): Promise<void> {
  await save((await load()).map((t) => (t.id === id ? { ...t, name: name.trim() || t.name, price } : t)));
}

// rimette le voci base eliminate (Revisione pompa, iniettori, Solo ricambi)
export async function restoreDefaultLabor(): Promise<number> {
  const list = await load();
  const missing = DEFAULTS.filter((d) => !list.some((t) => t.id === d.id));
  if (missing.length) await save([...DEFAULTS.filter((d) => missing.includes(d) || list.some((t) => t.id === d.id)).map((d) => list.find((t) => t.id === d.id) ?? d), ...list.filter((t) => !DEFAULTS.some((d) => d.id === t.id))]);
  return missing.length;
}

export function useLaborTypes(): LaborType[] {
  const [list, setList] = useState<LaborType[]>(cache ?? DEFAULTS);
  useEffect(() => {
    const l = () => void load().then((x) => setList([...x]));
    l();
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return list;
}
