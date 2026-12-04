import Dexie, { type Table } from 'dexie';

export type ProjectStatus = 'active' | 'invoiced' | 'archived';

export interface Project {
  id: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  address: string;
  notes: string;
  status: ProjectStatus;
  /** Markup for this job, overriding category defaults. null = not set. */
  markupPct: number | null;
  /** Markup for a category on this job only, by category id. */
  categoryMarkups: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

export interface Category {
  id: string;
  name: string;
  /** Default markup for this category. null = use the overall default. */
  markupPct: number | null;
  sort: number;
}

export interface Photo {
  id: string;
  projectId: string;
  /** Set when the photo belongs to a material item (item photo or receipt). */
  materialId: string | null;
  kind: 'property' | 'item' | 'receipt';
  blob: Blob;
  caption: string;
  createdAt: number;
}

export interface Material {
  id: string;
  projectId: string;
  name: string;
  categoryId: string;
  quantity: number;
  unit: string;
  unitCostCents: number;
  unitPriceCents: number;
  /** True when she typed the client price herself instead of using markup. */
  priceOverridden: boolean;
  date: string; // YYYY-MM-DD
  invoiceId: string | null;
  createdAt: number;
}

export interface Person {
  id: string;
  name: string;
  phone: string;
  note: string;
  payRateCents: number;
  billRateCents: number;
  isOwner: boolean;
  active: boolean;
  sort: number;
}

export interface TimeEntry {
  id: string;
  projectId: string;
  personId: string;
  date: string; // YYYY-MM-DD
  minutes: number;
  note: string;
  /** Rates are copied when the entry is saved, so later rate changes don't alter past work. */
  payRateCents: number;
  billRateCents: number;
  personName: string;
  isOwner: boolean;
  invoiceId: string | null;
  createdAt: number;
}

export type TaxMode = 'separate' | 'included';
export type TaxBase = 'materials' | 'all';

export interface InvoiceLine {
  kind: 'material' | 'labor';
  label: string;
  qtyLabel: string;
  amountCents: number;
}

export type InvoiceStatus = 'draft' | 'sent' | 'paid';

export interface Invoice {
  id: string;
  number: number;
  projectId: string;
  issueDate: string;
  periodStart: string | null;
  periodEnd: string | null;
  status: InvoiceStatus;
  materialsDisplay: 'items' | 'categories';
  laborDisplay: 'person' | 'single';
  taxMode: TaxMode;
  taxRatePct: number;
  taxBase: TaxBase;
  lines: InvoiceLine[];
  materialsCents: number;
  laborCents: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  /** Her costs for the billed items, for her own profit records. Never printed. */
  costCents: number;
  client: { name: string; address: string; phone: string; email: string };
  createdAt: number;
  sentAt: number | null;
  paidAt: number | null;
}

export interface Settings {
  id: 'app';
  businessName: string;
  businessTagline: string;
  businessAddress: string;
  businessPhone: string;
  businessEmail: string;
  logo: Blob | null;
  defaultMarkupPct: number;
  taxRatePct: number;
  taxMode: TaxMode;
  taxBase: TaxBase;
  nextInvoiceNumber: number;
  paymentTerms: string;
  invoiceNote: string;
  lastBackupAt: number | null;
  timer: { projectId: string; startedAt: number } | null;
}

export class AppDB extends Dexie {
  projects!: Table<Project, string>;
  categories!: Table<Category, string>;
  photos!: Table<Photo, string>;
  materials!: Table<Material, string>;
  people!: Table<Person, string>;
  timeEntries!: Table<TimeEntry, string>;
  invoices!: Table<Invoice, string>;
  settings!: Table<Settings, string>;

  constructor(name = 'invoicing-app') {
    super(name);
    this.version(1).stores({
      projects: 'id, status, updatedAt',
      categories: 'id, sort',
      photos: 'id, projectId, materialId, createdAt',
      materials: 'id, projectId, invoiceId, date, name, createdAt',
      people: 'id, sort',
      timeEntries: 'id, projectId, personId, invoiceId, date',
      invoices: 'id, projectId, number, status, issueDate',
      settings: 'id',
    });
  }
}

export const db = new AppDB();

export const ALL_TABLES = ['projects', 'categories', 'photos', 'materials', 'people', 'timeEntries', 'invoices', 'settings'] as const;

export function newId(): string {
  return crypto.randomUUID();
}

export function today(): string {
  return localDate(new Date());
}

export function localDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', opts);
}

export const DEFAULT_CATEGORIES: Array<[string, number | null]> = [
  ['Plants', null],
  ['Pots', null],
  ['Hardscape', null],
  ['Soil & potting mix', null],
  ['Gravel & rock', null],
  ['Wood', null],
  ['Fencing', null],
  ['Garden boxes', null],
  ['Fountains', null],
  ['Delivery', 0],
  ['Other', null],
];

export function defaultSettings(): Settings {
  return {
    id: 'app',
    businessName: '',
    businessTagline: 'Landscape design',
    businessAddress: '',
    businessPhone: '',
    businessEmail: '',
    logo: null,
    defaultMarkupPct: 40,
    taxRatePct: 7.25,
    taxMode: 'separate',
    taxBase: 'materials',
    nextInvoiceNumber: 1001,
    paymentTerms: 'Due on receipt',
    invoiceNote: 'Thank you!',
    lastBackupAt: null,
    timer: null,
  };
}

/** Fill in starting data the first time the app opens. */
export async function ensureSeed(database: AppDB = db): Promise<void> {
  await database.transaction('rw', database.settings, database.categories, database.people, async () => {
    if (!(await database.settings.get('app'))) await database.settings.put(defaultSettings());
    if ((await database.categories.count()) === 0) {
      await database.categories.bulkAdd(
        DEFAULT_CATEGORIES.map(([name, markupPct], i) => ({ id: newId(), name, markupPct, sort: i })),
      );
    }
    if ((await database.people.count()) === 0) {
      await database.people.add({
        id: newId(), name: 'You', phone: '', note: 'Design and site work', payRateCents: 0, billRateCents: 9500,
        isOwner: true, active: true, sort: 0,
      });
    }
  });
}
