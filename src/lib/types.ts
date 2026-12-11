export type Role = "admin" | "dipendente" | "tecnico" | "amministrazione";

export interface User {
  id: string;
  email: string;
  username?: string | null;
  google_email?: string | null;
  name: string;
  role: Role;
  disabled: boolean;
  created_at?: string | null;
}

export interface Customer {
  id: string;
  name: string;
  kind?: "privato" | "piva";
  cf?: string;
  sdi?: string;
  pec?: string;
  company: string;
  phone: string;
  email: string;
  piva: string;
  address: string;
  notes: string;
  created_at?: string | null;
  spent?: number;
}

export type JobStatus = "da_fare" | "in_corso" | "in_sospeso" | "collaudo" | "completato" | "consegnato";
export type JobPriority = "normale" | "alta" | "urgente";
export type WorkType = "pompa" | "iniettori" | "iniettore_pompa" | "turbo" | "manutenzione" | "altro";

export interface Job {
  id: string;
  customer_id: string;
  customer_name: string;
  vehicle: string;
  plate: string;
  work_type: WorkType | string;
  description: string;
  scheduled_date: string | null;
  priority: JobPriority | string;
  to_invoice?: boolean | null; // promemoria Da fatturare / Non da fatturare
  price: number;
  notes: string;
  status: JobStatus | string;
  pump_code?: string;
  fault?: string;
  error_codes?: string[];
  solution?: string;
  labor_hours?: number | null;
  external_costs?: number;
  parts?: JobPartLine[];
  bench_photos?: { id: string; mime: string; note: string; user_name: string; created_at: string }[];
  needed_parts?: { id: string; part_id: string; name: string; code: string; quantity: number; copied_qty?: number }[];
  payments?: JobPayment[]; // incassi e acconti
  paid_amount?: number;
  invoice_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface JobPayment {
  id: string;
  amount: number;
  date: string;
  method: string;
  note: string;
  cash_move_id?: string | null;
}

export interface JobPartLine {
  id: string;
  part_id: string;
  name: string;
  code: string;
  quantity: number;
  unit_price: number;
  warehouse?: string;
}

export type PartCategory = "pompe" | "pompette" | "iniettori" | "polverizzatori" | "testine" | "dischi_camme" | "pistoni_anticipo" | "filtri" | "ricambi";

export interface Part {
  id: string;
  name: string;
  code: string;
  alt_codes?: { code: string; label: string }[];
  category: PartCategory | string;
  quantity: number;
  min_stock: number;
  purchase_price: number;
  purchase_price_vat?: number;
  sale_price: number;
  supplier: string;
  location: string;
  vehicle_id?: string | null;
  created_at?: string | null;
}

export interface Payment {
  id: string;
  amount: number;
  date: string;
  method: string;
  note: string;
}

export type InvoiceStatus = "pagata" | "in_attesa" | "scaduta";

export interface Invoice {
  id: string;
  number: string;
  customer_id: string | null;
  customer_name: string;
  issue_date: string | null;
  due_date: string | null;
  amount: number;
  paid_amount: number;
  status: InvoiceStatus | string;
  payments: Payment[];
  notes: string;
  job_id?: string | null;
  customer_phone?: string;
  source?: string;
  has_attachment?: boolean;
  attachment_name?: string | null;
  created_at?: string | null;
}

export interface Renewal {
  id: string;
  tipo: "assicurazione" | "bollo" | "revisione" | "manutenzione" | string;
  data: string;
  costo: number;
  pagato: boolean;
  note: string;
}

export interface Deadline {
  tipo: string;
  data: string;
  giorni: number;
}

export interface Vehicle {
  id: string;
  name: string;
  plate: string;
  brand: string;
  model: string;
  insurance_expiry: string | null;
  bollo_expiry: string | null;
  revisione_expiry: string | null;
  vehicle_type?: "furgone" | "personale"; // furgone aziendale (con inventario) o auto personale / altro mezzo
  km?: number;
  last_service_km?: number;
  service_interval_km?: number;
  service_date?: string | null;
  notes: string;
  renewals: Renewal[];
  deadlines?: Deadline[];
  alert?: boolean;
  created_at?: string | null;
}

export interface Settings {
  name: string;
  piva: string;
  cf: string;
  address: string;
  phone: string;
  email: string;
  iban: string;
  sdi: string;
  pec: string;
  hourly_cost?: string;
  has_logo?: boolean;
  logo_version?: string;
}

export interface VoiceAction {
  id: string;
  type: string;
  summary: string;
  [key: string]: unknown;
}

export interface VoiceInterpretation {
  text: string;
  reply: string;
  actions: VoiceAction[];
}

export interface DashboardStats {
  oggi: string;
  mese_label: string;
  incassato_mese: number;
  emesso_mese: number;
  da_incassare: number;
  scadute_count: number;
  scadute_amount: number;
  lavori_attivi: number;
  lavori_oggi: number;
  lavori_per_stato: Record<string, number>;
  scorte_basse_count: number;
  inventario_furgone?: Array<{ vehicle_id: string; vehicle_name: string; giorni: number | null }>;
  tagliandi?: Array<{ vehicle_id: string; vehicle_name: string; km_mancanti: number }>;
  accantonamento_mese?: number;
  tasse_mese?: { mese_label: string; items: Array<{ id: string; category: string; title: string; amount: number; due_date: string; giorni: number }>; total: number; overdue_total: number; count: number };
  spese_in_scadenza?: Array<{ id: string; category: string; title: string; supplier?: string; amount: number; due_date: string; giorni: number; has_attachment?: boolean }>;
  ritiro_rifiuti?: { next_pickup: string; giorni: number; company: string } | null;
  scorte_basse: Array<Pick<Part, "id" | "name" | "code" | "category" | "quantity" | "min_stock">>;
  prossimi_lavori: Array<Job>;
  lavori_sospesi?: Array<{ id: string; customer_name: string; customer_kind?: string; vehicle: string; description: string; notes: string; work_type: string; updated_at: string | null }>;
  scadenze: Array<{
    vehicle_id: string;
    vehicle_name: string;
    targa: string;
    tipo: string;
    data: string;
    giorni: number;
  }>;
  serie_mensile: Array<{ chiave: string; label: string; incassato: number }>;
  clienti_count: number;
}

export interface Supplier {
  key: string;
  name: string;
  phone: string;
  email: string;
  contact: string;
  notes: string;
  saved: boolean;
  parts_count: number;
  low_count: number;
  primary?: boolean;
  expense_category?: string;
}

export interface SupplierInvoice {
  id: string;
  supplier: string;
  number: string;
  issue_date: string | null;
  due_date: string | null;
  taxable: number;
  vat: number;
  total: number;
  paid: boolean;
  paid_date: string | null;
  notes: string;
  status: "da_pagare" | "scaduta" | "pagata";
  has_attachment: boolean;
  attachment_name: string | null;
}

export interface LedgerMonth {
  month: number;
  attivo: number;
  attivo_imponibile: number;
  attivo_iva: number;
  passivo: number;
  passivo_imponibile: number;
  passivo_iva: number;
  saldo: number;
  iva_saldo: number;
}

export interface LedgerSummary {
  year: number;
  months: LedgerMonth[];
  totals: Omit<LedgerMonth, "month">;
  da_pagare: number;
  scadute: number;
}
