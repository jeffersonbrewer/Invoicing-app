import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, newId, today, type Material } from '../db';
import { centsToInput, formatMoney, parseMoney, parseNumber } from '../money';
import { applyMarkup, lineTotal, resolveMarkup } from '../pricing';
import { compressImage } from '../images';
import { touchProject } from '../store';
import { BackLink, BlobImg, Icon, NavBar, PickPhoto, go, toast } from '../ui';

const UNITS = ['each', 'gal', 'bag', 'yd', 'ton', 'cu ft', 'sq ft', 'ft'];

export default function MaterialForm({ projectId: newFor, id }: { projectId: string | null; id: string | null }) {
  const existing = useLiveQuery(async () => (id ? await db.materials.get(id) : undefined), [id]);
  const projectId = newFor ?? existing?.projectId ?? null;
  const ctx = useLiveQuery(async () => {
    if (!projectId) return null;
    const [project, categories, settings, recentAll, photos] = await Promise.all([
      db.projects.get(projectId),
      db.categories.orderBy('sort').toArray(),
      db.settings.get('app'),
      db.materials.orderBy('createdAt').reverse().limit(200).toArray(),
      id ? db.photos.where('materialId').equals(id).toArray() : Promise.resolve([]),
    ]);
    const seen = new Set<string>();
    const recent: Material[] = [];
    for (const m of recentAll) {
      const k = m.name.trim().toLowerCase();
      if (!seen.has(k)) { seen.add(k); recent.push(m); }
    }
    return { project, categories, settings, recent, photos };
  }, [projectId, id]);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState('each');
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [overridden, setOverridden] = useState(false);
  const [date, setDate] = useState(today());
  const [itemPhoto, setItemPhoto] = useState<Blob | null>(null);
  const [receipt, setReceipt] = useState<Blob | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded || !ctx) return;
    if (id) {
      if (!existing) return;
      setName(existing.name); setCategoryId(existing.categoryId); setQty(String(existing.quantity)); setUnit(existing.unit);
      setCost(centsToInput(existing.unitCostCents)); setPrice(centsToInput(existing.unitPriceCents)); setOverridden(existing.priceOverridden);
      setDate(existing.date);
      setItemPhoto(ctx.photos.find((p) => p.kind === 'item')?.blob ?? null);
      setReceipt(ctx.photos.find((p) => p.kind === 'receipt')?.blob ?? null);
    } else {
      setCategoryId(ctx.categories[0]?.id ?? '');
    }
    setLoaded(true);
  }, [ctx, existing, id, loaded]);

  const category = ctx?.categories.find((c) => c.id === categoryId);
  const markup = useMemo(() => resolveMarkup(ctx?.project, category, ctx?.settings?.defaultMarkupPct ?? 40), [ctx, category]);
  const costCents = parseMoney(cost);
  const autoPrice = costCents === null ? null : applyMarkup(costCents, markup.pct);
  const priceCents = overridden ? parseMoney(price) : autoPrice;
  const qtyN = parseNumber(qty) ?? 0;

  if (!ctx || !loaded) return null;
  if (!ctx.project) return <div className="empty">This project was deleted.</div>;
  const locked = !!existing?.invoiceId;
  const backTo = 'project/' + ctx.project.id;

  function pickRecent(m: Material) {
    setName(m.name); setCategoryId(m.categoryId); setUnit(m.unit); setCost(centsToInput(m.unitCostCents));
    setOverridden(false);
  }

  async function save() {
    if (!name.trim()) { toast('Add a name for the item.'); return; }
    if (costCents === null) { toast('Enter what you paid.'); return; }
    if (priceCents === null) { toast('Enter the client price.'); return; }
    if (qtyN <= 0) { toast('Enter a quantity.'); return; }
    const pid = ctx!.project!.id;
    const mid = id ?? newId();
    const fields = { name: name.trim(), categoryId, quantity: qtyN, unit, unitCostCents: costCents, unitPriceCents: priceCents, priceOverridden: overridden, date };
    await db.transaction('rw', db.materials, db.photos, async () => {
      if (id) await db.materials.update(id, fields);
      else await db.materials.add({ id: mid, projectId: pid, invoiceId: null, createdAt: Date.now(), ...fields });
      await db.photos.where('materialId').equals(mid).delete();
      if (itemPhoto) await db.photos.add({ id: newId(), projectId: pid, materialId: mid, kind: 'item', blob: itemPhoto, caption: name.trim(), createdAt: Date.now() });
      if (receipt) await db.photos.add({ id: newId(), projectId: pid, materialId: mid, kind: 'receipt', blob: receipt, caption: 'Receipt: ' + name.trim(), createdAt: Date.now() });
    });
    await touchProject(pid);
    go(backTo, true);
  }

  async function remove() {
    if (!id || !confirm('Delete this item?')) return;
    await db.transaction('rw', db.materials, db.photos, async () => {
      await db.photos.where('materialId').equals(id).delete();
      await db.materials.delete(id);
    });
    go(backTo, true);
  }

  if (locked && existing) {
    return (
      <div className="screen no-tabs">
        <NavBar title="Material" left={<BackLink to={backTo} label="Back" />} />
        <div className="pad stack" style={{ marginTop: 8 }}>
          {itemPhoto && <div className="card" style={{ overflow: 'hidden', maxHeight: 260 }}><BlobImg blob={itemPhoto} alt={existing.name} /></div>}
          <div className="card pad16 stack">
            <div className="strong" style={{ fontSize: 18 }}>{existing.name}</div>
            <div className="muted">{category?.name} · {existing.quantity} {existing.unit} · {existing.date}</div>
            <div className="row"><span className="grow">You paid</span><span>{formatMoney(lineTotal(existing.quantity, existing.unitCostCents))}</span></div>
            <div className="row"><span className="grow">Client price</span><span className="strong">{formatMoney(lineTotal(existing.quantity, existing.unitPriceCents))}</span></div>
          </div>
          <div className="tint row">{Icon.lock()}<span>This item is on an invoice, so it can't be changed. Delete the draft invoice to edit it.</span></div>
          {receipt && <div className="card" style={{ overflow: 'hidden' }}><div className="label" style={{ padding: '10px 14px 0' }}>Receipt</div><BlobImg blob={receipt} alt="Receipt" /></div>}
        </div>
      </div>
    );
  }

  const recent = ctx.recent.filter((m) => !name || m.name.toLowerCase().includes(name.toLowerCase())).filter((m) => m.name !== name).slice(0, 4);

  return (
    <div className="screen no-tabs">
      <NavBar title={id ? 'Edit material' : 'Add material'} left={<BackLink to={backTo} label="Cancel" />} right={<button className="navlink bold" onClick={save}>Save</button>} />
      <div className="pad stack" style={{ marginTop: 4 }}>
        {itemPhoto ? (
          <div className="row">
            <div className="thumb lg"><BlobImg blob={itemPhoto} alt="Item" /></div>
            <button className="linkbtn" onClick={() => setItemPhoto(null)}>Remove photo</button>
          </div>
        ) : (
          <div className="card row" style={{ borderStyle: 'dashed', padding: 14, justifyContent: 'center' }}>
            <PickPhoto capture onFiles={async (f) => setItemPhoto(await compressImage(f[0]))} className="btn primary small">{Icon.camera()}Take photo</PickPhoto>
            <PickPhoto onFiles={async (f) => setItemPhoto(await compressImage(f[0]))} className="btn small">From library</PickPhoto>
          </div>
        )}

        <div className="field">
          <label htmlFor="m-name">Item</label>
          <input id="m-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Japanese maple, 10 gal" autoComplete="off" />
          {recent.length > 0 && (
            <div className="chips" style={{ marginTop: 8 }}>
              <span className="small muted" style={{ alignSelf: 'center' }}>Recent:</span>
              {recent.map((m) => <button key={m.id} type="button" className="chip" onClick={() => pickRecent(m)}>{m.name}</button>)}
            </div>
          )}
        </div>

        <div>
          <div className="label">Category</div>
          <div className="chips">
            {ctx.categories.map((c) => (
              <button key={c.id} type="button" className={'chip' + (c.id === categoryId ? ' on' : '')} aria-pressed={c.id === categoryId} onClick={() => setCategoryId(c.id)}>{c.name}</button>
            ))}
          </div>
        </div>

        <div className="grid2">
          <div className="field">
            <label htmlFor="m-qty">Quantity</label>
            <input id="m-qty" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="m-unit">Unit</label>
            <input id="m-unit" list="units" value={unit} onChange={(e) => setUnit(e.target.value)} />
            <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </div>
        </div>

        <div className="field">
          <label htmlFor="m-cost">You paid, per {!unit || unit === 'each' ? 'item' : unit}</label>
          <input id="m-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="$0.00" />
        </div>

        <div className="tint stack" style={{ gap: 10 }}>
          <div className="row">
            <div className="grow">
              <label htmlFor="m-price" className="small" style={{ color: '#3F4A43' }}>Client price, per {!unit || unit === 'each' ? 'item' : unit}</label>
              {overridden ? (
                <input id="m-price" className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} style={{ marginTop: 4 }} autoFocus />
              ) : (
                <div className="strong" style={{ fontSize: 24 }}>{autoPrice === null ? '—' : formatMoney(autoPrice)}</div>
              )}
            </div>
            {overridden ? (
              <button className="btn small" onClick={() => setOverridden(false)}>Use markup</button>
            ) : (
              <button className="btn small" onClick={() => { setPrice(autoPrice === null ? '' : centsToInput(autoPrice)); setOverridden(true); }}>Type a price</button>
            )}
          </div>
          <div className="small" style={{ color: '#3F4A43' }}>
            {overridden ? 'Your own price for this item.' : `${markup.pct}% markup, from ${markup.from}.`}
          </div>
          {costCents !== null && priceCents !== null && qtyN > 0 && (
            <div className="row small" style={{ borderTop: '1px solid #C5D6CB', paddingTop: 10, justifyContent: 'space-between' }}>
              <span>You pay {formatMoney(lineTotal(qtyN, costCents))}</span>
              <span>Client pays {formatMoney(lineTotal(qtyN, priceCents))}</span>
              <span className="strong green">+{formatMoney(lineTotal(qtyN, priceCents) - lineTotal(qtyN, costCents))}</span>
            </div>
          )}
        </div>

        <div className="field"><label htmlFor="m-date">Date</label><input id="m-date" type="date" value={date} onChange={(e) => setDate(e.target.value || today())} /></div>

        <div>
          <div className="label">Receipt (optional)</div>
          {receipt ? (
            <div className="row"><div className="thumb lg"><BlobImg blob={receipt} alt="Receipt" /></div><button className="linkbtn" onClick={() => setReceipt(null)}>Remove receipt</button></div>
          ) : (
            <PickPhoto capture onFiles={async (f) => setReceipt(await compressImage(f[0], 2000, 0.75))}>{Icon.camera()}Photo of receipt</PickPhoto>
          )}
        </div>

        {id && <button className="btn danger block" style={{ marginTop: 16 }} onClick={remove}>Delete item</button>}
      </div>
    </div>
  );
}
