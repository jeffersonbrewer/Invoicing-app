// All money is stored as whole cents (integers) so totals never drift.

export function formatMoney(cents: number, opts: { showCents?: boolean } = {}): string {
  const showCents = opts.showCents ?? true;
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rest = abs % 100;
  const d = dollars.toLocaleString('en-US');
  if (!showCents) return `${sign}$${Math.round(abs / 100).toLocaleString('en-US')}`;
  return `${sign}$${d}.${String(rest).padStart(2, '0')}`;
}

/** Parse what someone typed ("$1,234.5", "12", ".99") into cents. Returns null if it isn't a number. */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[$,\s]/g, '');
  if (cleaned === '' || !/^-?\d*\.?\d*$/.test(cleaned) || cleaned === '.' || cleaned === '-') return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

/** Cents to a plain editable string, e.g. 12345 -> "123.45". */
export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toFixed(2);
}

/** Parse a plain number such as a quantity or percent. */
export function parseNumber(input: string): number | null {
  const cleaned = input.replace(/[,%\s]/g, '');
  if (cleaned === '' || cleaned === '.') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function formatQty(q: number): string {
  return Number.isInteger(q) ? String(q) : String(Math.round(q * 100) / 100);
}

export function formatHours(minutes: number): string {
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : Math.round(h * 100) / 100} h`;
}
