import { db, newId, today, type Invoice, type Material, type TimeEntry } from './db';
import { buildInvoice, type InvoiceOptions } from './pricing';

/** Create an invoice from the chosen unbilled lines and lock those lines to it. */
export async function createInvoice(args: {
  projectId: string;
  materialIds: string[];
  timeIds: string[];
  periodStart: string | null;
  periodEnd: string | null;
  options: InvoiceOptions;
}): Promise<Invoice> {
  return db.transaction('rw', [db.invoices, db.materials, db.timeEntries, db.settings, db.projects, db.categories], async () => {
    const settings = (await db.settings.get('app'))!;
    const project = (await db.projects.get(args.projectId))!;
    const materials = (await db.materials.bulkGet(args.materialIds)).filter((m): m is Material => !!m && !m.invoiceId);
    const time = (await db.timeEntries.bulkGet(args.timeIds)).filter((t): t is TimeEntry => !!t && !t.invoiceId);
    const categories = await db.categories.toArray();
    const calc = buildInvoice(materials, time, categories, args.options);
    const inv: Invoice = {
      id: newId(),
      number: settings.nextInvoiceNumber,
      projectId: project.id,
      issueDate: today(),
      periodStart: args.periodStart,
      periodEnd: args.periodEnd,
      status: 'draft',
      ...args.options,
      ...calc,
      client: { name: project.clientName, address: project.address, phone: project.clientPhone, email: project.clientEmail },
      createdAt: Date.now(),
      sentAt: null,
      paidAt: null,
    };
    await db.invoices.add(inv);
    await db.settings.update('app', { nextInvoiceNumber: settings.nextInvoiceNumber + 1 });
    await Promise.all(materials.map((m) => db.materials.update(m.id, { invoiceId: inv.id })));
    await Promise.all(time.map((t) => db.timeEntries.update(t.id, { invoiceId: inv.id })));
    return inv;
  });
}

/** Delete an invoice and put its lines back into "not billed". */
export async function deleteInvoice(id: string): Promise<void> {
  await db.transaction('rw', [db.invoices, db.materials, db.timeEntries, db.settings], async () => {
    const inv = await db.invoices.get(id);
    await db.materials.where('invoiceId').equals(id).modify({ invoiceId: null });
    await db.timeEntries.where('invoiceId').equals(id).modify({ invoiceId: null });
    await db.invoices.delete(id);
    // If it was the most recent number, reuse it so numbers stay in order.
    const s = await db.settings.get('app');
    if (inv && s && s.nextInvoiceNumber === inv.number + 1) await db.settings.update('app', { nextInvoiceNumber: inv.number });
  });
}

export async function deleteProject(id: string): Promise<void> {
  await db.transaction('rw', [db.projects, db.materials, db.timeEntries, db.photos, db.invoices], async () => {
    await db.materials.where('projectId').equals(id).delete();
    await db.timeEntries.where('projectId').equals(id).delete();
    await db.photos.where('projectId').equals(id).delete();
    await db.invoices.where('projectId').equals(id).delete();
    await db.projects.delete(id);
  });
}

export async function touchProject(id: string): Promise<void> {
  await db.projects.update(id, { updatedAt: Date.now() });
}
