import { describe, expect, it } from 'vitest';
import { applyMarkup, buildInvoice, projectTotals, resolveMarkup } from './pricing';
import { parseMoney, formatMoney } from './money';
import type { Category, Material, TimeEntry } from './db';

const plants: Category = { id: 'c1', name: 'Plants', markupPct: 50, sort: 0 };
const pots: Category = { id: 'c2', name: 'Pots', markupPct: null, sort: 1 };

function mat(p: Partial<Material>): Material {
  return { id: 'm', projectId: 'p', name: 'Item', categoryId: 'c1', quantity: 1, unit: 'each', unitCostCents: 0, unitPriceCents: 0,
    priceOverridden: false, date: '2026-11-01', invoiceId: null, createdAt: 0, ...p };
}
function time(p: Partial<TimeEntry>): TimeEntry {
  return { id: 't', projectId: 'p', personId: 'x', date: '2026-11-01', minutes: 60, note: '', payRateCents: 0, billRateCents: 0,
    personName: 'Marco', isOwner: false, invoiceId: null, createdAt: 0, ...p };
}

describe('money', () => {
  it('parses and formats', () => {
    expect(parseMoney('$1,234.5')).toBe(123450);
    expect(parseMoney('abc')).toBeNull();
    expect(formatMoney(644410)).toBe('$6,444.10');
  });
});

describe('markup lookup', () => {
  const none = { markupPct: null, categoryMarkups: {} };
  it('job + category beats everything', () => {
    expect(resolveMarkup({ markupPct: 30, categoryMarkups: { c1: 70 } }, plants, 40).pct).toBe(70);
  });
  it('job beats category', () => {
    expect(resolveMarkup({ markupPct: 30, categoryMarkups: {} }, plants, 40).pct).toBe(30);
  });
  it('category beats default', () => {
    expect(resolveMarkup(none, plants, 40).pct).toBe(50);
  });
  it('falls back to default', () => {
    expect(resolveMarkup(none, pots, 40).pct).toBe(40);
  });
  it('applies markup in cents', () => {
    expect(applyMarkup(16000, 50)).toBe(24000);
  });
});

describe('invoice', () => {
  const materials = [
    mat({ name: 'Blue spruce', quantity: 3, unitCostCents: 18500, unitPriceCents: 27750 }),
    mat({ name: 'Glazed pot', categoryId: 'c2', quantity: 2, unitCostCents: 14000, unitPriceCents: 22400 }),
  ];
  const hours = [
    time({ personId: 'me', personName: 'You', isOwner: true, minutes: 9 * 60, billRateCents: 9500 }),
    time({ personId: 'm', minutes: 8 * 60, payRateCents: 3500, billRateCents: 5500 }),
    time({ personId: 'm', minutes: 8 * 60, payRateCents: 3500, billRateCents: 5500 }),
  ];
  const opts = { materialsDisplay: 'items' as const, laborDisplay: 'person' as const, taxMode: 'separate' as const, taxRatePct: 7.25, taxBase: 'materials' as const };

  it('taxes materials only, as its own line', () => {
    const inv = buildInvoice(materials, hours, [plants, pots], opts);
    expect(inv.materialsCents).toBe(83250 + 44800);
    expect(inv.laborCents).toBe(85500 + 88000);
    expect(inv.taxCents).toBe(Math.round(128050 * 0.0725));
    expect(inv.totalCents).toBe(inv.subtotalCents + inv.taxCents);
    expect(inv.lines.map((l) => l.label)).toEqual(['Blue spruce', 'Glazed pot', 'Design', 'Marco']);
    expect(inv.lines[3].qtyLabel).toBe('16 h');
  });

  it('can tax everything, or include tax in prices', () => {
    expect(buildInvoice(materials, hours, [plants, pots], { ...opts, taxBase: 'all' }).taxCents).toBe(Math.round(301550 * 0.0725));
    expect(buildInvoice(materials, hours, [plants, pots], { ...opts, taxMode: 'included' }).taxCents).toBe(0);
  });

  it('groups by category and single labor line', () => {
    const inv = buildInvoice(materials, hours, [plants, pots], { ...opts, materialsDisplay: 'categories', laborDisplay: 'single' });
    expect(inv.lines.map((l) => [l.label, l.amountCents])).toEqual([['Plants', 83250], ['Pots', 44800], ['Labor', 173500]]);
  });

  it('project totals track unbilled and profit', () => {
    const t = projectTotals([...materials, mat({ quantity: 1, unitCostCents: 100, unitPriceCents: 150, invoiceId: 'i' })], hours, [{ subtotalCents: 150 }]);
    expect(t.unbilledCents).toBe(301550);
    expect(t.profitCents).toBe((83250 - 55500) + (44800 - 28000) + 50 + (173500 - 56000));
  });
});
