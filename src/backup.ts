import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { db, ALL_TABLES, localDate, type AppDB } from './db';
import { materialCost, materialPrice, timeBill, timePay } from './pricing';

const FORMAT = 'invoicing-app-backup';

/** Make one .zip file holding every record and photo. */
export async function makeBackup(database: AppDB = db): Promise<File> {
  const files: Record<string, Uint8Array> = {};
  const data: Record<string, unknown[]> = {};
  for (const name of ALL_TABLES) {
    const rows = await database.table(name).toArray();
    data[name] = await Promise.all(
      rows.map(async (row: Record<string, unknown>) => {
        const copy: Record<string, unknown> = { ...row };
        for (const [k, v] of Object.entries(row)) {
          if (v instanceof Blob) {
            const path = `blobs/${name}-${String(row.id)}-${k}`;
            files[path] = new Uint8Array(await v.arrayBuffer());
            copy[k] = { $blob: path, type: v.type };
          }
        }
        return copy;
      }),
    );
  }
  files['data.json'] = strToU8(JSON.stringify({ format: FORMAT, version: 1, createdAt: Date.now(), data }));
  // Photos are already compressed, so store without re-compressing (level 0) to keep it fast on a phone.
  const zipped = zipSync(files, { level: 0 });
  return new File([zipped as BlobPart], `invoices-backup-${localDate(new Date())}.zip`, { type: 'application/zip' });
}

export interface BackupSummary {
  createdAt: number;
  projects: number;
  photos: number;
}

/** Replace everything on this device with the contents of a backup file. */
export async function restoreBackup(file: Blob, database: AppDB = db): Promise<BackupSummary> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  if (!files['data.json']) throw new Error("This doesn't look like a backup from this app.");
  const parsed = JSON.parse(strFromU8(files['data.json']));
  if (parsed.format !== FORMAT) throw new Error("This doesn't look like a backup from this app.");
  const data = parsed.data as Record<string, Record<string, unknown>[]>;
  const revive = (row: Record<string, unknown>) => {
    const out: Record<string, unknown> = { ...row };
    for (const [k, v] of Object.entries(row)) {
      if (v && typeof v === 'object' && '$blob' in (v as object)) {
        const ref = v as { $blob: string; type: string };
        const bytes = files[ref.$blob];
        out[k] = bytes ? new Blob([bytes as BlobPart], { type: ref.type }) : null;
      }
    }
    return out;
  };
  await database.transaction('rw', ALL_TABLES.map((n) => database.table(n)), async () => {
    for (const name of ALL_TABLES) {
      const t = database.table(name);
      await t.clear();
      const rows = (data[name] ?? []).map(revive);
      if (rows.length) await t.bulkAdd(rows);
    }
  });
  return { createdAt: parsed.createdAt, projects: data.projects?.length ?? 0, photos: data.photos?.length ?? 0 };
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}

const dollars = (c: number) => (c / 100).toFixed(2);

/** Spreadsheet export for her accountant: one zip with materials, time and invoices as CSV files. */
export async function makeCsvExport(year: number | null, database: AppDB = db): Promise<File> {
  const inYear = (d: string) => year === null || d.startsWith(String(year));
  const projects = new Map((await database.projects.toArray()).map((p) => [p.id, p]));
  const cats = new Map((await database.categories.toArray()).map((c) => [c.id, c]));
  const invoices = await database.invoices.toArray();
  const invNum = new Map(invoices.map((i) => [i.id, i.number]));

  const materials = (await database.materials.toArray()).filter((m) => inYear(m.date)).sort((a, b) => a.date.localeCompare(b.date));
  const time = (await database.timeEntries.toArray()).filter((t) => inYear(t.date)).sort((a, b) => a.date.localeCompare(b.date));

  const mCsv = toCsv(
    ['Date', 'Project', 'Item', 'Category', 'Quantity', 'Unit', 'Your cost each', 'Client price each', 'Your cost total', 'Client total', 'Profit', 'Invoice #'],
    materials.map((m) => [m.date, projects.get(m.projectId)?.clientName, m.name, cats.get(m.categoryId)?.name, m.quantity, m.unit,
      dollars(m.unitCostCents), dollars(m.unitPriceCents), dollars(materialCost(m)), dollars(materialPrice(m)),
      dollars(materialPrice(m) - materialCost(m)), m.invoiceId ? invNum.get(m.invoiceId) : '']),
  );
  const tCsv = toCsv(
    ['Date', 'Project', 'Person', 'Hours', 'Pay rate', 'Bill rate', 'Pay total', 'Billed total', 'Note', 'Invoice #'],
    time.map((t) => [t.date, projects.get(t.projectId)?.clientName, t.personName, (t.minutes / 60).toFixed(2), dollars(t.payRateCents),
      dollars(t.billRateCents), dollars(timePay(t)), dollars(timeBill(t)), t.note, t.invoiceId ? invNum.get(t.invoiceId) : '']),
  );
  const iCsv = toCsv(
    ['Invoice #', 'Date', 'Client', 'Status', 'Materials', 'Labor', 'Subtotal', 'Sales tax', 'Total', 'Your costs', 'Profit'],
    invoices.filter((i) => inYear(i.issueDate)).sort((a, b) => a.number - b.number).map((i) => [i.number, i.issueDate, i.client.name, i.status,
      dollars(i.materialsCents), dollars(i.laborCents), dollars(i.subtotalCents), dollars(i.taxCents), dollars(i.totalCents),
      dollars(i.costCents), dollars(i.subtotalCents - i.costCents)]),
  );
  const label = year ?? 'all';
  const zipped = zipSync({
    [`materials-${label}.csv`]: strToU8(mCsv),
    [`time-${label}.csv`]: strToU8(tCsv),
    [`invoices-${label}.csv`]: strToU8(iCsv),
  });
  return new File([zipped as BlobPart], `invoices-spreadsheets-${label}.zip`, { type: 'application/zip' });
}
