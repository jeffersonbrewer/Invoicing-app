import { jsPDF } from 'jspdf';
import type { Invoice, Settings } from './db';
import { formatDate } from './db';
import { formatMoney } from './money';
import { blobToDataUrl, imageSize } from './images';

const GREEN: [number, number, number] = [47, 93, 70];
const INK: [number, number, number] = [30, 42, 35];
const MUTED: [number, number, number] = [91, 102, 95];
const RULE: [number, number, number] = [226, 224, 214];

export function invoiceFileName(inv: Invoice): string {
  const client = inv.client.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client';
  return `Invoice-${inv.number}-${client}.pdf`;
}

/** Build the client-facing PDF on the phone. Shows client prices only, never her costs. */
export async function invoicePdf(inv: Invoice, s: Settings): Promise<Blob> {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 54;
  let y = M;

  // Header: logo + business on the left, INVOICE on the right.
  let textX = M;
  if (s.logo) {
    try {
      const url = await blobToDataUrl(s.logo);
      const { w, h } = await imageSize(s.logo);
      const lh = 48;
      const lw = Math.min(140, (w / h) * lh);
      doc.addImage(url, url.includes('image/png') ? 'PNG' : 'JPEG', M, y - 6, lw, lh);
      textX = M + lw + 12;
    } catch {
      /* skip a logo that can't be read */
    }
  }
  doc.setTextColor(...GREEN).setFont('helvetica', 'bold').setFontSize(18);
  doc.text(s.businessName || 'Your business name', textX, y + 10);
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...MUTED);
  const bizLines = [s.businessTagline, s.businessAddress, [s.businessPhone, s.businessEmail].filter(Boolean).join('  ·  ')]
    .filter(Boolean)
    .flatMap((l) => l.split('\n'));
  bizLines.forEach((l, i) => doc.text(l, textX, y + 26 + i * 13));

  doc.setTextColor(...INK).setFont('helvetica', 'bold').setFontSize(20);
  doc.text('INVOICE', W - M, y + 10, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...MUTED);
  doc.text(`#${inv.number}`, W - M, y + 26, { align: 'right' });
  doc.text(formatDate(inv.issueDate), W - M, y + 39, { align: 'right' });

  y += Math.max(60, 26 + bizLines.length * 13 + 10);

  // Bill to / period.
  doc.setDrawColor(...RULE).setLineWidth(1).line(M, y, W - M, y);
  y += 20;
  doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...MUTED);
  doc.text('BILL TO', M, y);
  doc.text('FOR WORK', W - M, y, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(...INK);
  const billTo = [inv.client.name, ...inv.client.address.split('\n'), inv.client.email].filter(Boolean);
  billTo.forEach((l, i) => doc.text(l, M, y + 16 + i * 14));
  const period = inv.periodStart && inv.periodEnd ? `${formatDate(inv.periodStart)} to ${formatDate(inv.periodEnd)}` : 'Through ' + formatDate(inv.issueDate);
  doc.text(period, W - M, y + 16, { align: 'right' });
  if (s.paymentTerms) doc.text(s.paymentTerms, W - M, y + 30, { align: 'right' });
  y += 16 + Math.max(billTo.length, 2) * 14 + 18;

  // Lines.
  const colQty = W - M - 110;
  const colAmt = W - M;
  const section = (title: string) => {
    if (y > H - 120) { doc.addPage(); y = M; }
    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...MUTED);
    doc.text(title.toUpperCase(), M, y);
    doc.text(title === 'Materials' ? 'QTY' : 'HOURS', colQty, y, { align: 'right' });
    doc.text('AMOUNT', colAmt, y, { align: 'right' });
    y += 6;
    doc.setDrawColor(...RULE).line(M, y, W - M, y);
    y += 16;
  };
  const row = (label: string, qty: string, cents: number) => {
    if (y > H - 100) { doc.addPage(); y = M; }
    doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(...INK);
    const wrapped = doc.splitTextToSize(label, colQty - M - 60) as string[];
    doc.text(wrapped, M, y);
    doc.text(qty, colQty, y, { align: 'right' });
    doc.text(formatMoney(cents), colAmt, y, { align: 'right' });
    y += 16 * wrapped.length;
  };

  const mats = inv.lines.filter((l) => l.kind === 'material');
  const labor = inv.lines.filter((l) => l.kind === 'labor');
  if (mats.length) {
    section('Materials');
    mats.forEach((l) => row(l.label, l.qtyLabel, l.amountCents));
    y += 10;
  }
  if (labor.length) {
    section('Labor');
    labor.forEach((l) => row(l.label, l.qtyLabel, l.amountCents));
    y += 10;
  }

  // Totals.
  if (y > H - 130) { doc.addPage(); y = M; }
  const tx = W - M - 220;
  doc.setDrawColor(...RULE).line(tx, y, W - M, y);
  y += 18;
  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(...MUTED);
  if (inv.taxMode === 'separate') {
    doc.text('Subtotal', tx, y);
    doc.setTextColor(...INK).text(formatMoney(inv.subtotalCents), W - M, y, { align: 'right' });
    y += 16;
    doc.setTextColor(...MUTED).text(`Sales tax ${inv.taxRatePct}%${inv.taxBase === 'materials' ? ' on materials' : ''}`, tx, y);
    doc.setTextColor(...INK).text(formatMoney(inv.taxCents), W - M, y, { align: 'right' });
    y += 10;
  }
  doc.setDrawColor(...INK).setLineWidth(1.5).line(tx, y, W - M, y);
  y += 22;
  doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...INK);
  doc.text('Total due', tx, y);
  doc.text(formatMoney(inv.totalCents), W - M, y, { align: 'right' });
  if (inv.taxMode === 'included') {
    y += 16;
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...MUTED);
    doc.text('Sales tax included', tx, y);
  }

  if (s.invoiceNote) {
    y += 40;
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...MUTED);
    doc.text(doc.splitTextToSize(s.invoiceNote, W - 2 * M) as string[], M, y);
  }
  return doc.output('blob');
}
