import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, formatDate, localDate, newId, type Settings as S } from '../db';
import { formatMoney, parseNumber } from '../money';
import { makeBackup, makeCsvExport, restoreBackup } from '../backup';
import { shareOrDownload } from '../share';
import { compressImage } from '../images';
import { materialCost, materialPrice, timeBill, timePay } from '../pricing';
import { BackLink, BlobImg, Icon, NavBar, PickPhoto, Seg, TabBar, go, relativeDay, toast } from '../ui';

export function SettingsHome() {
  const data = useLiveQuery(async () => ({ s: await db.settings.get('app'), cats: await db.categories.orderBy('sort').toArray(), photos: await db.photos.count() }), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [usage, setUsage] = useState<string | null>(null);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => e.usage !== undefined && setUsage(`${Math.round(e.usage / 1_000_000)} MB`)).catch(() => {});
  }, []);
  if (!data?.s) return null;
  const { s, cats } = data;

  async function backup() {
    setBusy('backup');
    try {
      const file = await makeBackup();
      const result = await shareOrDownload(file, 'Invoices backup');
      if (result !== 'cancelled') {
        await db.settings.update('app', { lastBackupAt: Date.now() });
        toast(result === 'shared' ? 'Backup made. Choose "Save to Files" to keep it in iCloud Drive.' : 'Backup saved to your downloads.');
      }
    } catch (e) {
      toast('Backup failed: ' + (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function restore(files: File[]) {
    if (!confirm('Restoring replaces everything in the app on this device with what is in the backup file. Continue?')) return;
    setBusy('restore');
    try {
      const r = await restoreBackup(files[0]);
      toast(`Restored ${r.projects} projects and ${r.photos} photos from ${formatDate(localDate(new Date(r.createdAt)))}.`);
      go('', true);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const markupSummary = [`Default ${s.defaultMarkupPct}%`, ...cats.filter((c) => c.markupPct !== null).slice(0, 2).map((c) => `${c.name} ${c.markupPct}%`)].join(' · ');
  const Row = ({ to, title, sub }: { to: string; title: string; sub?: string }) => (
    <button className="list-row" onClick={() => go(to)}>
      <span className="grow"><span style={{ display: 'block' }}>{title}</span>{sub && <span className="small muted" style={{ display: 'block' }}>{sub}</span>}</span>
      <span className="chev">›</span>
    </button>
  );

  return (
    <div className="screen">
      <div className="header"><h1>Settings</h1></div>
      <div className="pad stack" style={{ gap: 16 }}>
        <div className="warn stack" style={{ gap: 10 }}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <span className="clay">{Icon.cloud()}</span>
            <div className="grow">
              <div className="strong">Back up your data</div>
              <div className="small" style={{ color: 'var(--muted2)', marginTop: 2 }}>
                Everything lives only on this device. Last backup: {s.lastBackupAt ? `${formatDate(localDate(new Date(s.lastBackupAt)))} (${relativeDay(s.lastBackupAt)})` : 'never'}.
              </div>
            </div>
          </div>
          <button className="btn clay" disabled={!!busy} onClick={backup}>{busy === 'backup' ? 'Making backup…' : 'Save backup'}</button>
          <PickPhoto accept=".zip,application/zip" onFiles={restore} className="linkbtn">{busy === 'restore' ? 'Restoring…' : 'Restore from a backup file'}</PickPhoto>
        </div>

        <div className="list">
          <Row to="settings/business" title="Business name, logo, address" sub={s.businessName || 'Not set yet'} />
          <Row to="settings/markup" title="Markup" sub={markupSummary} />
          <Row to="settings/tax" title="Sales tax" sub={`${s.taxRatePct}% on ${s.taxBase === 'materials' ? 'materials' : 'everything'} · ${s.taxMode === 'separate' ? 'own line on invoices' : 'included in prices'}`} />
          <Row to="settings/invoices" title="Invoices" sub={`Next number ${s.nextInvoiceNumber} · ${s.paymentTerms}`} />
          <Row to="settings/categories" title="Categories" sub={`${cats.length} categories`} />
        </div>
        <div className="list">
          <Row to="settings/summary" title={`${new Date().getFullYear()} summary and export`} sub="Billed, costs and profit; spreadsheet for taxes" />
        </div>
        <div className="small muted" style={{ textAlign: 'center' }}>{data.photos} photos{usage ? ` · using ${usage} on this device` : ''}</div>
      </div>
      <TabBar active="settings" />
    </div>
  );
}

function useSettingsForm() {
  const s = useLiveQuery(() => db.settings.get('app'), []);
  const [f, setF] = useState<S | null>(null);
  useEffect(() => { if (s && !f) setF(s); }, [s, f]);
  const save = async (patch: Partial<S>) => { await db.settings.update('app', patch); go('settings', true); };
  return { f, setF, save };
}

export function BusinessSettings() {
  const { f, setF, save } = useSettingsForm();
  if (!f) return null;
  const set = (k: keyof S) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="screen no-tabs">
      <NavBar title="Business" left={<BackLink to="settings" label="Cancel" />} right={<button className="navlink bold" onClick={() => save({
        businessName: f.businessName, businessTagline: f.businessTagline, businessAddress: f.businessAddress, businessPhone: f.businessPhone, businessEmail: f.businessEmail, logo: f.logo,
      })}>Save</button>} />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="hint" style={{ marginTop: 0 }}>This appears at the top of every invoice.</div>
        <div className="field"><label htmlFor="b-name">Business name</label><input id="b-name" value={f.businessName} onChange={set('businessName')} /></div>
        <div className="field"><label htmlFor="b-tag">Line under the name</label><input id="b-tag" value={f.businessTagline} onChange={set('businessTagline')} placeholder="Landscape design" /></div>
        <div className="field"><label htmlFor="b-addr">Address</label><textarea id="b-addr" value={f.businessAddress} onChange={set('businessAddress')} /></div>
        <div className="grid2">
          <div className="field"><label htmlFor="b-phone">Phone</label><input id="b-phone" type="tel" value={f.businessPhone} onChange={set('businessPhone')} /></div>
          <div className="field"><label htmlFor="b-email">Email</label><input id="b-email" type="email" value={f.businessEmail} onChange={set('businessEmail')} /></div>
        </div>
        <div>
          <div className="label">Logo (optional)</div>
          {f.logo ? (
            <div className="row"><div className="thumb lg" style={{ background: '#fff', border: '1px solid var(--line)' }}><BlobImg blob={f.logo} alt="Logo" /></div><button className="linkbtn" onClick={() => setF({ ...f, logo: null })}>Remove logo</button></div>
          ) : (
            <PickPhoto onFiles={async (files) => setF({ ...f, logo: files[0].type === 'image/png' ? files[0] : await compressImage(files[0], 600, 0.9) })}>{Icon.image()}Choose logo</PickPhoto>
          )}
        </div>
      </div>
    </div>
  );
}

export function MarkupSettings() {
  const { f, save } = useSettingsForm();
  const cats = useLiveQuery(() => db.categories.orderBy('sort').toArray(), []);
  const [catVals, setCatVals] = useState<Record<string, string> | null>(null);
  const [def, setDef] = useState<string | null>(null);
  useEffect(() => { if (cats && !catVals) setCatVals(Object.fromEntries(cats.map((c) => [c.id, c.markupPct === null ? '' : String(c.markupPct)]))); }, [cats, catVals]);
  useEffect(() => { if (f && def === null) setDef(String(f.defaultMarkupPct)); }, [f, def]);
  if (!f || !cats || !catVals || def === null) return null;
  async function saveAll() {
    const d = parseNumber(def!);
    if (d === null) { toast('Enter a default markup.'); return; }
    await db.transaction('rw', db.categories, async () => {
      for (const c of cats!) await db.categories.update(c.id, { markupPct: parseNumber(catVals![c.id] ?? '') });
    });
    await save({ defaultMarkupPct: d });
  }
  return (
    <div className="screen no-tabs">
      <NavBar title="Markup" left={<BackLink to="settings" label="Cancel" />} right={<button className="navlink bold" onClick={saveAll}>Save</button>} />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="tint small">Client price = what you paid + markup. A job can have its own markup (edit the project), and you can always type a price for one item.</div>
        <div className="field"><label htmlFor="mk-def">Default markup (%)</label><input id="mk-def" inputMode="decimal" value={def} onChange={(e) => setDef(e.target.value)} /></div>
        <div className="label" style={{ marginTop: 8 }}>By category (blank = default)</div>
        <div className="grid2">
          {cats.map((c) => (
            <div className="field" key={c.id}><label htmlFor={'mk-' + c.id}>{c.name} (%)</label>
              <input id={'mk-' + c.id} inputMode="decimal" placeholder={`${def}`} value={catVals[c.id] ?? ''} onChange={(e) => setCatVals({ ...catVals, [c.id]: e.target.value })} /></div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TaxSettings() {
  const { f, setF, save } = useSettingsForm();
  const [rate, setRate] = useState<string | null>(null);
  useEffect(() => { if (f && rate === null) setRate(String(f.taxRatePct)); }, [f, rate]);
  if (!f || rate === null) return null;
  return (
    <div className="screen no-tabs">
      <NavBar title="Sales tax" left={<BackLink to="settings" label="Cancel" />} right={<button className="navlink bold" onClick={() => {
        const r = parseNumber(rate);
        if (r === null) { toast('Enter the tax rate.'); return; }
        save({ taxRatePct: r, taxMode: f.taxMode, taxBase: f.taxBase });
      }}>Save</button>} />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="field"><label htmlFor="tx-rate">Tax rate (%)</label><input id="tx-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></div>
        <div><div className="label">Charge tax on</div><Seg value={f.taxBase} onChange={(v) => setF({ ...f, taxBase: v })} options={[['materials', 'Materials only'], ['all', 'Whole invoice']]} /></div>
        <div><div className="label">On invoices, by default</div><Seg value={f.taxMode} onChange={(v) => setF({ ...f, taxMode: v })} options={[['separate', 'Own line'], ['included', 'Included in prices']]} /></div>
        <div className="hint">You can switch this on each invoice too. Check your rate with the Utah State Tax Commission; it depends on where the work is.</div>
      </div>
    </div>
  );
}

export function InvoiceSettings() {
  const { f, setF, save } = useSettingsForm();
  const [num, setNum] = useState<string | null>(null);
  useEffect(() => { if (f && num === null) setNum(String(f.nextInvoiceNumber)); }, [f, num]);
  if (!f || num === null) return null;
  return (
    <div className="screen no-tabs">
      <NavBar title="Invoices" left={<BackLink to="settings" label="Cancel" />} right={<button className="navlink bold" onClick={() => {
        const n = parseNumber(num);
        if (n === null || n < 1) { toast('Enter the next invoice number.'); return; }
        save({ nextInvoiceNumber: Math.floor(n), paymentTerms: f.paymentTerms, invoiceNote: f.invoiceNote });
      }}>Save</button>} />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="field"><label htmlFor="iv-num">Next invoice number</label><input id="iv-num" inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value)} /></div>
        <div className="field"><label htmlFor="iv-terms">Payment terms</label><input id="iv-terms" value={f.paymentTerms} onChange={(e) => setF({ ...f, paymentTerms: e.target.value })} placeholder="Due on receipt" /></div>
        <div className="field"><label htmlFor="iv-note">Note at the bottom</label><textarea id="iv-note" value={f.invoiceNote} onChange={(e) => setF({ ...f, invoiceNote: e.target.value })} placeholder="Thank you! Checks payable to…" /></div>
      </div>
    </div>
  );
}

export function CategorySettings() {
  const cats = useLiveQuery(() => db.categories.orderBy('sort').toArray(), []);
  const used = useLiveQuery(async () => new Set((await db.materials.toArray()).map((m) => m.categoryId)), []);
  const [name, setName] = useState('');
  if (!cats || !used) return null;
  async function add() {
    if (!name.trim()) return;
    await db.categories.add({ id: newId(), name: name.trim(), markupPct: null, sort: (cats!.at(-1)?.sort ?? 0) + 1 });
    setName('');
  }
  return (
    <div className="screen no-tabs">
      <NavBar title="Categories" left={<BackLink to="settings" label="Settings" />} />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="list">
          {cats.map((c, i) => (
            <div key={c.id} className="list-row" style={{ cursor: 'default' }}>
              <input className="input grow" aria-label="Category name" defaultValue={c.name} onBlur={(e) => e.target.value.trim() && db.categories.update(c.id, { name: e.target.value.trim() })} />
              <button className="btn small" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={async () => {
                const prev = cats[i - 1];
                await db.categories.update(c.id, { sort: prev.sort });
                await db.categories.update(prev.id, { sort: c.sort });
              }}>↑</button>
              <button className="btn small danger" aria-label={`Delete ${c.name}`} disabled={used.has(c.id)} title={used.has(c.id) ? 'In use' : ''} onClick={() => db.categories.delete(c.id)}>✕</button>
            </div>
          ))}
        </div>
        <div className="hint" style={{ marginTop: 0 }}>Categories with items in them can't be deleted, only renamed.</div>
        <div className="row">
          <input className="input grow" aria-label="New category" placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary" onClick={add}>Add</button>
        </div>
      </div>
    </div>
  );
}

export function YearSummary() {
  const [year, setYear] = useState(new Date().getFullYear());
  const data = useLiveQuery(async () => {
    const y = String(year);
    const [materials, time, invoices] = await Promise.all([
      db.materials.filter((m) => m.date.startsWith(y)).toArray(),
      db.timeEntries.filter((t) => t.date.startsWith(y)).toArray(),
      db.invoices.filter((i) => i.issueDate.startsWith(y)).toArray(),
    ]);
    return {
      mCost: materials.reduce((s, m) => s + materialCost(m), 0),
      mPrice: materials.reduce((s, m) => s + materialPrice(m), 0),
      lPay: time.reduce((s, t) => s + timePay(t), 0),
      lBill: time.reduce((s, t) => s + timeBill(t), 0),
      invoiced: invoices.reduce((s, i) => s + i.totalCents, 0),
      tax: invoices.reduce((s, i) => s + i.taxCents, 0),
      paid: invoices.filter((i) => i.status === 'paid').reduce((s, i) => s + i.totalCents, 0),
      count: invoices.length,
    };
  }, [year]);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const Line = ({ label, cents, strong }: { label: string; cents: number; strong?: boolean }) => (
    <div className="row"><span className="grow muted">{label}</span><span className={strong ? 'strong' : ''}>{formatMoney(cents)}</span></div>
  );
  return (
    <div className="screen no-tabs">
      <NavBar title={`${year} summary`} left={<BackLink to="settings" label="Settings" />} />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="chips">{[year - 1, year, year + 1].filter((y) => y <= new Date().getFullYear()).map((y) => <button key={y} className={'chip' + (y === year ? ' on' : '')} onClick={() => setYear(y)}>{y}</button>)}</div>
        <div className="card pad16 stack" style={{ gap: 8 }}>
          <div className="strong">Materials</div>
          <Line label="You paid" cents={data.mCost} />
          <Line label="Client prices" cents={data.mPrice} />
          <Line label="Markup earned" cents={data.mPrice - data.mCost} strong />
        </div>
        <div className="card pad16 stack" style={{ gap: 8 }}>
          <div className="strong">Labor</div>
          <Line label="Crew pay" cents={data.lPay} />
          <Line label="Billed for labor" cents={data.lBill} />
          <Line label="Labor profit (incl. your own time)" cents={data.lBill - data.lPay} strong />
        </div>
        <div className="card pad16 stack" style={{ gap: 8 }}>
          <div className="strong">Invoices ({data.count})</div>
          <Line label="Invoiced, with tax" cents={data.invoiced} />
          <Line label="Sales tax collected" cents={data.tax} />
          <Line label="Paid so far" cents={data.paid} strong />
        </div>
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await shareOrDownload(await makeCsvExport(year), `${year} spreadsheets`); } finally { setBusy(false); }
        }}>{Icon.share()}Export {year} spreadsheet</button>
        <div className="hint" style={{ marginTop: 0 }}>A zip with three spreadsheets (materials, time, invoices) that open in Numbers or Excel.</div>
      </div>
    </div>
  );
}
