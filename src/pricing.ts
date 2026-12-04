import type { Category, Invoice, InvoiceLine, Material, Project, TaxBase, TaxMode, TimeEntry } from './db';
import { formatHours, formatQty } from './money';

export interface MarkupSource {
  pct: number;
  /** Plain-language explanation shown under the price. */
  from: string;
}

/**
 * Markup lookup order: this job + category, then this job, then the category default, then the overall default.
 * (A price typed for one item overrides all of these; that is handled by the caller.)
 */
export function resolveMarkup(
  project: Pick<Project, 'markupPct' | 'categoryMarkups'> | undefined,
  category: Pick<Category, 'id' | 'name' | 'markupPct'> | undefined,
  defaultPct: number,
): MarkupSource {
  if (project && category && project.categoryMarkups[category.id] !== undefined) {
    return { pct: project.categoryMarkups[category.id], from: `this job's ${category.name} markup` };
  }
  if (project && project.markupPct !== null && project.markupPct !== undefined) {
    return { pct: project.markupPct, from: "this job's markup" };
  }
  if (category && category.markupPct !== null && category.markupPct !== undefined) {
    return { pct: category.markupPct, from: `your ${category.name} markup` };
  }
  return { pct: defaultPct, from: 'your default markup' };
}

export function applyMarkup(costCents: number, pct: number): number {
  return Math.round(costCents * (1 + pct / 100));
}

export function lineTotal(qty: number, unitCents: number): number {
  return Math.round(qty * unitCents);
}

export function materialPrice(m: Pick<Material, 'quantity' | 'unitPriceCents'>): number {
  return lineTotal(m.quantity, m.unitPriceCents);
}

export function materialCost(m: Pick<Material, 'quantity' | 'unitCostCents'>): number {
  return lineTotal(m.quantity, m.unitCostCents);
}

export function timeBill(t: Pick<TimeEntry, 'minutes' | 'billRateCents'>): number {
  return Math.round((t.minutes / 60) * t.billRateCents);
}

export function timePay(t: Pick<TimeEntry, 'minutes' | 'payRateCents'>): number {
  return Math.round((t.minutes / 60) * t.payRateCents);
}

export interface ProjectTotals {
  unbilledCents: number;
  invoicedCents: number;
  /** Client price minus her cost, over everything logged (billed or not). */
  profitCents: number;
  materialCostCents: number;
  materialPriceCents: number;
  laborPayCents: number;
  laborBillCents: number;
}

export function projectTotals(materials: Material[], time: TimeEntry[], invoices: Pick<Invoice, 'subtotalCents'>[]): ProjectTotals {
  let unbilled = 0, mCost = 0, mPrice = 0, lPay = 0, lBill = 0;
  for (const m of materials) {
    const p = materialPrice(m);
    mPrice += p;
    mCost += materialCost(m);
    if (!m.invoiceId) unbilled += p;
  }
  for (const t of time) {
    const b = timeBill(t);
    lBill += b;
    lPay += timePay(t);
    if (!t.invoiceId) unbilled += b;
  }
  const invoiced = invoices.reduce((s, i) => s + i.subtotalCents, 0);
  return {
    unbilledCents: unbilled,
    invoicedCents: invoiced,
    profitCents: mPrice - mCost + (lBill - lPay),
    materialCostCents: mCost,
    materialPriceCents: mPrice,
    laborPayCents: lPay,
    laborBillCents: lBill,
  };
}

export interface InvoiceOptions {
  materialsDisplay: 'items' | 'categories';
  laborDisplay: 'person' | 'single';
  taxMode: TaxMode;
  taxRatePct: number;
  taxBase: TaxBase;
}

export interface InvoiceCalc {
  lines: InvoiceLine[];
  materialsCents: number;
  laborCents: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  costCents: number;
}

export function buildInvoice(
  materials: Material[],
  time: TimeEntry[],
  categories: Category[],
  opts: InvoiceOptions,
): InvoiceCalc {
  const lines: InvoiceLine[] = [];
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Other';
  const catSort = (id: string) => categories.find((c) => c.id === id)?.sort ?? 999;

  const sortedMaterials = [...materials].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  if (opts.materialsDisplay === 'items') {
    for (const m of sortedMaterials) {
      lines.push({
        kind: 'material',
        label: m.name,
        qtyLabel: `${formatQty(m.quantity)}${m.unit && m.unit !== 'each' ? ' ' + m.unit : ''}`,
        amountCents: materialPrice(m),
      });
    }
  } else {
    const groups = new Map<string, { count: number; cents: number }>();
    for (const m of sortedMaterials) {
      const g = groups.get(m.categoryId) ?? { count: 0, cents: 0 };
      g.count += 1;
      g.cents += materialPrice(m);
      groups.set(m.categoryId, g);
    }
    [...groups.entries()]
      .sort((a, b) => catSort(a[0]) - catSort(b[0]))
      .forEach(([id, g]) => lines.push({ kind: 'material', label: catName(id), qtyLabel: `${g.count} item${g.count === 1 ? '' : 's'}`, amountCents: g.cents }));
  }

  if (opts.laborDisplay === 'person') {
    // Her own time is listed as "Design"; crew hours are grouped by person.
    const byPerson = new Map<string, { label: string; minutes: number; cents: number; owner: boolean }>();
    for (const t of time) {
      const key = t.personId + ':' + t.billRateCents;
      const g = byPerson.get(key) ?? { label: t.isOwner ? 'Design' : t.personName, minutes: 0, cents: 0, owner: t.isOwner };
      g.minutes += t.minutes;
      g.cents += timeBill(t);
      byPerson.set(key, g);
    }
    [...byPerson.values()]
      .sort((a, b) => Number(b.owner) - Number(a.owner) || a.label.localeCompare(b.label))
      .forEach((g) => lines.push({ kind: 'labor', label: g.label, qtyLabel: formatHours(g.minutes), amountCents: g.cents }));
  } else if (time.length) {
    const minutes = time.reduce((s, t) => s + t.minutes, 0);
    lines.push({ kind: 'labor', label: 'Labor', qtyLabel: formatHours(minutes), amountCents: time.reduce((s, t) => s + timeBill(t), 0) });
  }

  const materialsCents = materials.reduce((s, m) => s + materialPrice(m), 0);
  const laborCents = time.reduce((s, t) => s + timeBill(t), 0);
  const subtotalCents = materialsCents + laborCents;
  const taxable = opts.taxBase === 'materials' ? materialsCents : subtotalCents;
  const taxCents = opts.taxMode === 'separate' ? Math.round((taxable * opts.taxRatePct) / 100) : 0;
  const costCents = materials.reduce((s, m) => s + materialCost(m), 0) + time.reduce((s, t) => s + timePay(t), 0);
  return { lines, materialsCents, laborCents, subtotalCents, taxCents, totalCents: subtotalCents + taxCents, costCents };
}
