import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, formatDate, localDate, today, type TaxMode } from '../db';
import { formatHours, formatMoney, formatQty } from '../money';
import { buildInvoice, materialPrice, timeBill } from '../pricing';
import { createInvoice } from '../store';
import { BackLink, NavBar, Seg, go } from '../ui';

type Period = 'all' | 'month' | 'last' | 'custom';

function monthRange(offset: number): [string, string] {
  const d = new Date();
  const start = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  const end = new Date(d.getFullYear(), d.getMonth() + offset + 1, 0);
  return [localDate(start), localDate(end)];
}

export default function InvoiceNew({ projectId }: { projectId: string }) {
  const ctx = useLiveQuery(async () => {
    const [project, materials, time, categories, settings] = await Promise.all([
      db.projects.get(projectId),
      db.materials.where('projectId').equals(projectId).filter((m) => !m.invoiceId).toArray(),
      db.timeEntries.where('projectId').equals(projectId).filter((t) => !t.invoiceId).toArray(),
      db.categories.orderBy('sort').toArray(),
      db.settings.get('app'),
    ]);
    return { project, materials, time, categories, settings };
  }, [projectId]);

  const [period, setPeriod] = useState<Period>('all');
  const [from, setFrom] = useState(monthRange(0)[0]);
  const [to, setTo] = useState(today());
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [materialsDisplay, setMaterialsDisplay] = useState<'items' | 'categories'>('items');
  const [laborDisplay, setLaborDisplay] = useState<'person' | 'single'>('person');
  const [taxMode, setTaxMode] = useState<TaxMode>('separate');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (ctx?.settings) setTaxMode(ctx.settings.taxMode); }, [ctx?.settings?.taxMode]);

  const range: [string, string] | null = period === 'all' ? null : period === 'month' ? monthRange(0) : period === 'last' ? monthRange(-1) : [from, to];
  const inRange = (d: string) => !range || (d >= range[0] && d <= range[1]);
  const mats = useMemo(() => (ctx?.materials ?? []).filter((m) => inRange(m.date)), [ctx, range?.[0], range?.[1]]);
  const hrs = useMemo(() => (ctx?.time ?? []).filter((t) => inRange(t.date)), [ctx, range?.[0], range?.[1]]);

  if (!ctx) return null;
  if (!ctx.project || !ctx.settings) return <div className="empty">This project was deleted.</div>;
  const settings = ctx.settings;
  const selM = mats.filter((m) => !excluded.has(m.id));
  const selT = hrs.filter((t) => !excluded.has(t.id));
  const opts = { materialsDisplay, laborDisplay, taxMode, taxRatePct: settings.taxRatePct, taxBase: settings.taxBase };
  const calc = buildInvoice(selM, selT, ctx.categories, opts);

  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(excluded);
    ids.forEach((i) => (on ? next.delete(i) : next.add(i)));
    setExcluded(next);
  };
  const toggleOpen = (k: string) => { const n = new Set(open); if (n.has(k)) n.delete(k); else n.add(k); setOpen(n); };

  const groups = ctx.categories
    .map((c) => ({ key: c.id, name: c.name, items: mats.filter((m) => m.categoryId === c.id) }))
    .filter((g) => g.items.length);
  const orphan = mats.filter((m) => !ctx.categories.some((c) => c.id === m.categoryId));
  if (orphan.length) groups.push({ key: 'other', name: 'Other', items: orphan });

  const people = [...new Map(hrs.map((t) => [t.personId, t.personName])).entries()];

  async function create() {
    setBusy(true);
    const inv = await createInvoice({
      projectId, materialIds: selM.map((m) => m.id), timeIds: selT.map((t) => t.id),
      periodStart: range?.[0] ?? null, periodEnd: range?.[1] ?? null, options: opts,
    });
    go('invoice/' + inv.id, true);
  }

  const GroupBox = ({ title, total, children }: { title: string; total: number; children: React.ReactNode }) => (
    <div className="card">
      <div className="row small strong" style={{ padding: '10px 14px', color: 'var(--muted2)', borderBottom: '1px solid #ECEAE2' }}>
        <span className="grow">{title}</span><span>{formatMoney(total)}</span>
      </div>
      <div style={{ padding: '2px 14px 6px' }}>{children}</div>
    </div>
  );

  return (
    <div className="screen with-actions">
      <NavBar title={`Invoice · ${ctx.project.clientName}`} left={<BackLink to={'project/' + projectId} label="Cancel" />} />
      <div className="pad stack" style={{ marginTop: 4 }}>
        <div>
          <div className="label">What it covers</div>
          <div className="chips">
            {([['all', 'Whole job'], ['month', 'This month'], ['last', 'Last month'], ['custom', 'Pick dates']] as Array<[Period, string]>).map(([k, l]) => (
              <button key={k} type="button" className={'chip' + (period === k ? ' on' : '')} onClick={() => setPeriod(k)}>{l}</button>
            ))}
          </div>
          {period === 'custom' && (
            <div className="grid2" style={{ marginTop: 10 }}>
              <div className="field"><label htmlFor="i-from">From</label><input id="i-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
              <div className="field"><label htmlFor="i-to">To</label><input id="i-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            </div>
          )}
          <div className="hint">{range ? `Not yet billed, ${formatDate(range[0])} to ${formatDate(range[1])}` : 'Everything not yet billed on this job'}</div>
        </div>

        {mats.length === 0 && hrs.length === 0 && <div className="empty">Nothing unbilled in this period.</div>}

        {mats.length > 0 && (
          <GroupBox title={`Materials · ${selM.length} of ${mats.length} items`} total={calc.materialsCents}>
            {groups.map((g) => {
              const on = g.items.filter((m) => !excluded.has(m.id));
              return (
                <div key={g.key}>
                  <div className="row">
                    <label className="check grow">
                      <input type="checkbox" checked={on.length > 0} ref={(el) => { if (el) el.indeterminate = on.length > 0 && on.length < g.items.length; }}
                        onChange={(e) => toggle(g.items.map((m) => m.id), e.target.checked)} />
                      <span className="grow">{g.name} ({g.items.length})</span>
                    </label>
                    <button className="linkbtn small" onClick={() => toggleOpen(g.key)} aria-expanded={open.has(g.key)}>{open.has(g.key) ? 'Hide' : 'Items'}</button>
                    <span style={{ minWidth: 84, textAlign: 'right' }}>{formatMoney(on.reduce((s, m) => s + materialPrice(m), 0))}</span>
                  </div>
                  {open.has(g.key) && g.items.map((m) => (
                    <label key={m.id} className="check small" style={{ paddingLeft: 34 }}>
                      <input type="checkbox" checked={!excluded.has(m.id)} onChange={(e) => toggle([m.id], e.target.checked)} />
                      <span className="grow">{m.name} · {formatQty(m.quantity)} {m.unit}</span>
                      <span>{formatMoney(materialPrice(m))}</span>
                    </label>
                  ))}
                </div>
              );
            })}
          </GroupBox>
        )}

        {hrs.length > 0 && (
          <GroupBox title={`Labor · ${formatHours(selT.reduce((s, t) => s + t.minutes, 0))}`} total={calc.laborCents}>
            {people.map(([pid, name]) => {
              const items = hrs.filter((t) => t.personId === pid);
              const on = items.filter((t) => !excluded.has(t.id));
              const key = 'p-' + pid;
              return (
                <div key={pid}>
                  <div className="row">
                    <label className="check grow">
                      <input type="checkbox" checked={on.length > 0} ref={(el) => { if (el) el.indeterminate = on.length > 0 && on.length < items.length; }}
                        onChange={(e) => toggle(items.map((t) => t.id), e.target.checked)} />
                      <span className="grow">{items[0].isOwner ? 'Design (you)' : name}, {formatHours(on.reduce((s, t) => s + t.minutes, 0))}</span>
                    </label>
                    <button className="linkbtn small" onClick={() => toggleOpen(key)} aria-expanded={open.has(key)}>{open.has(key) ? 'Hide' : 'Days'}</button>
                    <span style={{ minWidth: 84, textAlign: 'right' }}>{formatMoney(on.reduce((s, t) => s + timeBill(t), 0))}</span>
                  </div>
                  {open.has(key) && items.map((t) => (
                    <label key={t.id} className="check small" style={{ paddingLeft: 34 }}>
                      <input type="checkbox" checked={!excluded.has(t.id)} onChange={(e) => toggle([t.id], e.target.checked)} />
                      <span className="grow">{formatDate(t.date, { month: 'short', day: 'numeric' })} · {formatHours(t.minutes)}</span>
                      <span>{formatMoney(timeBill(t))}</span>
                    </label>
                  ))}
                </div>
              );
            })}
          </GroupBox>
        )}

        <div className="grid2">
          <div><div className="label">Materials show</div><Seg value={materialsDisplay} onChange={setMaterialsDisplay} options={[['items', 'Each item'], ['categories', 'Totals']]} /></div>
          <div><div className="label">Labor shows</div><Seg value={laborDisplay} onChange={setLaborDisplay} options={[['person', 'By person'], ['single', 'One line']]} /></div>
        </div>
        <div>
          <div className="label">Sales tax</div>
          <Seg value={taxMode} onChange={setTaxMode} options={[['separate', 'Own line'], ['included', 'Included in prices']]} />
          {taxMode === 'separate' && (
            <div className="hint">{settings.taxRatePct}% on {settings.taxBase === 'materials' ? 'materials only' : 'the whole invoice'}: {formatMoney(calc.taxCents)}. Change the rate in Settings.</div>
          )}
        </div>
      </div>

      <div className="actions">
        <div className="actions-inner row">
          <div className="grow">
            <div className="small muted">{taxMode === 'separate' ? `Total with ${formatMoney(calc.taxCents)} tax` : 'Invoice total'}</div>
            <div className="strong" style={{ fontSize: 24 }}>{formatMoney(calc.totalCents)}</div>
          </div>
          <button className="btn primary" disabled={busy || (selM.length === 0 && selT.length === 0)} onClick={create}>Create invoice</button>
        </div>
      </div>
    </div>
  );
}
