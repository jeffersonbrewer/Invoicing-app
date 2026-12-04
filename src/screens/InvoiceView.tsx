import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, formatDate } from '../db';
import { formatMoney } from '../money';
import { shareOrDownload } from '../share';
import { deleteInvoice } from '../store';
import { BackLink, BlobImg, Icon, NavBar, go, toast } from '../ui';

export default function InvoiceView({ id }: { id: string }) {
  const data = useLiveQuery(async () => ({ inv: await db.invoices.get(id), s: await db.settings.get('app') }), [id]);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const { inv, s } = data;
  if (!inv || !s) return <div className="empty">This invoice was deleted. <a href="#/">Back to projects</a></div>;
  const backTo = 'project/' + inv.projectId;

  async function send() {
    setBusy(true);
    try {
      const { invoiceFileName, invoicePdf } = await import('../pdf');
      const blob = await invoicePdf(inv!, s!);
      const file = new File([blob], invoiceFileName(inv!), { type: 'application/pdf' });
      const result = await shareOrDownload(file, `Invoice #${inv!.number}`);
      if (result !== 'cancelled' && inv!.status === 'draft') {
        await db.invoices.update(inv!.id, { status: 'sent', sentAt: Date.now() });
        toast(result === 'downloaded' ? 'PDF saved. Marked as sent.' : 'Marked as sent.');
      }
    } catch (e) {
      toast('Could not make the PDF: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const msg = inv!.status === 'draft'
      ? 'Delete this draft? Its items go back to "not billed."'
      : `Invoice #${inv!.number} was already ${inv!.status}. Delete it anyway? Its items go back to "not billed."`;
    if (!confirm(msg)) return;
    await deleteInvoice(inv!.id);
    go(backTo, true);
  }

  const mats = inv.lines.filter((l) => l.kind === 'material');
  const labor = inv.lines.filter((l) => l.kind === 'labor');
  const profit = inv.subtotalCents - inv.costCents;

  return (
    <div className="screen with-actions" style={{ background: 'var(--seg)' }}>
      <NavBar title={`Invoice #${inv.number}`} left={<BackLink to={backTo} label="Back" />}
        right={<span className={'status ' + inv.status} style={{ marginRight: 8 }}>{inv.status[0].toUpperCase() + inv.status.slice(1)}</span>} />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="paper">
          <div className="row" style={{ alignItems: 'flex-start' }}>
            {s.logo && <div style={{ width: 56, height: 40 }}><BlobImg blob={s.logo} alt="Logo" /></div>}
            <div className="grow">
              <div className="strong green" style={{ fontSize: 15 }}>{s.businessName || 'Your business name'}</div>
              <div className="muted" style={{ whiteSpace: 'pre-line' }}>{[s.businessTagline, s.businessAddress].filter(Boolean).join('\n')}</div>
            </div>
            <div className="right">
              <div className="strong" style={{ fontSize: 15, letterSpacing: 1 }}>INVOICE</div>
              <div className="muted">#{inv.number} · {formatDate(inv.issueDate)}</div>
            </div>
          </div>
          <div className="row" style={{ marginTop: 14, alignItems: 'flex-start' }}>
            <div className="grow"><div className="strong muted">Bill to</div><div>{inv.client.name}</div><div style={{ whiteSpace: 'pre-line' }}>{inv.client.address}</div></div>
            <div className="right">
              <div className="strong muted">For work</div>
              <div>{inv.periodStart && inv.periodEnd ? `${formatDate(inv.periodStart)} to ${formatDate(inv.periodEnd)}` : 'Through ' + formatDate(inv.issueDate)}</div>
              <div>{s.paymentTerms}</div>
            </div>
          </div>
          <div className="lines" style={{ marginTop: 14 }}>
            {mats.length > 0 && <><div className="h">Materials</div><div className="h right">Qty</div><div className="h right">Amount</div></>}
            {mats.map((l, i) => <Line key={'m' + i} label={l.label} qty={l.qtyLabel} cents={l.amountCents} />)}
            {labor.length > 0 && <><div className="h">Labor</div><div className="h right">Hours</div><div className="h right">Amount</div></>}
            {labor.map((l, i) => <Line key={'l' + i} label={l.label} qty={l.qtyLabel} cents={l.amountCents} />)}
          </div>
          {inv.taxMode === 'separate' && (
            <div className="lines" style={{ marginTop: 12, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
              <div className="muted">Subtotal</div><div /><div className="right">{formatMoney(inv.subtotalCents)}</div>
              <div className="muted">Sales tax {inv.taxRatePct}%{inv.taxBase === 'materials' ? ' on materials' : ''}</div><div /><div className="right">{formatMoney(inv.taxCents)}</div>
            </div>
          )}
          <div className="row" style={{ marginTop: 8, paddingTop: 8, borderTop: '2px solid var(--ink)' }}>
            <span className="grow strong">Total due</span>
            <span className="strong" style={{ fontSize: 16 }}>{formatMoney(inv.totalCents)}</span>
          </div>
          {inv.taxMode === 'included' && <div className="muted" style={{ marginTop: 4 }}>Sales tax included</div>}
          {s.invoiceNote && <div className="muted" style={{ marginTop: 12 }}>{s.invoiceNote}</div>}
        </div>

        <div className="card pad16 small">
          <div className="strong" style={{ marginBottom: 4 }}>Only you see this</div>
          <div className="row"><span className="grow muted">Your costs (materials and crew pay)</span><span>{formatMoney(inv.costCents)}</span></div>
          <div className="row"><span className="grow muted">Your profit on this invoice</span><span className="strong green">{formatMoney(profit)}</span></div>
        </div>

        <div className="row">
          {inv.status !== 'paid' ? (
            <button className="btn grow" onClick={() => db.invoices.update(inv.id, { status: 'paid', paidAt: Date.now(), sentAt: inv.sentAt ?? Date.now() })}>Mark as paid</button>
          ) : (
            <button className="btn grow" onClick={() => db.invoices.update(inv.id, { status: 'sent', paidAt: null })}>Mark as not paid</button>
          )}
          <button className="btn danger" onClick={remove}>Delete</button>
        </div>
        {inv.paidAt && <div className="hint">Paid {formatDate(new Date(inv.paidAt).toISOString().slice(0, 10))}</div>}
      </div>

      <div className="actions">
        <div className="actions-inner stack" style={{ gap: 6 }}>
          <button className="btn primary block" disabled={busy} onClick={send}>{Icon.share()}{busy ? 'Making PDF…' : inv.status === 'draft' ? 'Send PDF' : 'Send PDF again'}</button>
          <div className="small muted" style={{ textAlign: 'center' }}>Opens Mail, Messages or Files on your phone.</div>
        </div>
      </div>
    </div>
  );
}

function Line({ label, qty, cents }: { label: string; qty: string; cents: number }) {
  return <><div>{label}</div><div className="right">{qty}</div><div className="right">{formatMoney(cents)}</div></>;
}
