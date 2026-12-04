import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, formatDate, newId, type Photo } from '../db';
import { formatHours, formatMoney, formatQty } from '../money';
import { materialCost, materialPrice, projectTotals, timeBill } from '../pricing';
import { compressImage } from '../images';
import { touchProject } from '../store';
import { elapsed, startTimer, stopTimer } from '../timer';
import { BackLink, BlobImg, Icon, NavBar, PickPhoto, go, toast } from '../ui';

type Tab = 'photos' | 'materials' | 'time' | 'invoices';

export default function ProjectDetail({ id }: { id: string }) {
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('tab-' + id) as Tab) || 'materials');
  const [viewing, setViewing] = useState<Photo | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => sessionStorage.setItem('tab-' + id, tab), [id, tab]);

  const data = useLiveQuery(async () => {
    const [project, materials, time, invoices, photos, categories, settings] = await Promise.all([
      db.projects.get(id),
      db.materials.where('projectId').equals(id).toArray(),
      db.timeEntries.where('projectId').equals(id).toArray(),
      db.invoices.where('projectId').equals(id).toArray(),
      db.photos.where('projectId').equals(id).toArray(),
      db.categories.toArray(),
      db.settings.get('app'),
    ]);
    return { project, materials, time, invoices, photos, categories, settings };
  }, [id]);

  const timerHere = data?.settings?.timer?.projectId === id;
  useEffect(() => {
    if (!timerHere) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [timerHere]);

  if (!data) return null;
  if (!data.project) return <div className="empty">This project was deleted. <a href="#/">Back to projects</a></div>;
  const { project, materials, time, invoices, photos, categories, settings } = data;
  const totals = projectTotals(materials, time, invoices);
  const itemPhoto = new Map<string, Blob>();
  for (const p of photos) if (p.materialId && p.kind === 'item' && !itemPhoto.has(p.materialId)) itemPhoto.set(p.materialId, p.blob);
  const catName = (cid: string) => categories.find((c) => c.id === cid)?.name ?? 'Other';

  async function addPhotos(files: File[]) {
    for (const f of files) {
      const blob = await compressImage(f);
      await db.photos.add({ id: newId(), projectId: id, materialId: null, kind: 'property', blob, caption: '', createdAt: Date.now() });
    }
    await touchProject(id);
    toast(files.length === 1 ? 'Photo added' : `${files.length} photos added`);
  }

  const propertyPhotos = photos.filter((p) => p.kind === 'property').sort((a, b) => b.createdAt - a.createdAt);
  const sortedMaterials = [...materials].sort((a, b) => Number(!!a.invoiceId) - Number(!!b.invoiceId) || b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const sortedTime = [...time].sort((a, b) => Number(!!a.invoiceId) - Number(!!b.invoiceId) || b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const invNumber = (iid: string | null) => invoices.find((i) => i.id === iid)?.number;

  return (
    <div className="screen with-actions">
      <NavBar title="" left={<BackLink to="" label="Projects" />}
        right={<button className="navlink" aria-label="Edit project details" onClick={() => go(`project/${id}/edit`)}>{Icon.edit()}</button>} />
      <div className="pad">
        <h1 style={{ margin: 0, fontSize: 28, letterSpacing: -0.4 }}>{project.clientName}</h1>
        <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>
          {[project.address.split('\n')[0], project.clientPhone].filter(Boolean).join(' · ') || 'No address yet'}
        </div>
        <div className="card grid3" style={{ marginTop: 14, padding: '14px 16px' }}>
          <div><div className="small muted">Unbilled</div><div className="strong clay" style={{ fontSize: 18 }}>{formatMoney(totals.unbilledCents, { showCents: false })}</div></div>
          <div><div className="small muted">Invoiced</div><div className="strong" style={{ fontSize: 18 }}>{formatMoney(totals.invoicedCents, { showCents: false })}</div></div>
          <div><div className="small muted">Your profit</div><div className="strong green" style={{ fontSize: 18 }}>{formatMoney(totals.profitCents, { showCents: false })}</div></div>
        </div>
        <div className="tabs" role="tablist" style={{ marginTop: 14 }}>
          {(['photos', 'materials', 'time', 'invoices'] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
          ))}
        </div>
      </div>

      <div className="pad stack" style={{ marginTop: 12 }}>
        {tab === 'photos' && (
          <>
            <div className="row">
              <PickPhoto capture onFiles={addPhotos} className="btn primary small grow">{Icon.camera()}Take photo</PickPhoto>
              <PickPhoto multiple onFiles={addPhotos} className="btn small grow">{Icon.image()}From library</PickPhoto>
            </div>
            {propertyPhotos.length === 0 && <div className="empty">Photos of the property go here: before, during and after.</div>}
            <div className="photos">
              {propertyPhotos.map((p) => (
                <button key={p.id} onClick={() => setViewing(p)} aria-label={p.caption || 'Open photo'}><BlobImg blob={p.blob} alt={p.caption} /></button>
              ))}
            </div>
          </>
        )}

        {tab === 'materials' && (
          <>
            <div className="row small muted"><span className="grow">{materials.length} items · {materials.filter((m) => !m.invoiceId).length} not billed</span><span>Your cost / Client price</span></div>
            {materials.length === 0 && <div className="empty">No materials yet. Tap <strong>+ Material</strong> when you buy something for this job.</div>}
            {sortedMaterials.map((m) => (
              <button key={m.id} className={'item' + (m.invoiceId ? ' locked' : '')} onClick={() => go('material/' + m.id)}>
                <div className="thumb">{m.invoiceId ? Icon.lock(22) : itemPhoto.get(m.id) ? <BlobImg blob={itemPhoto.get(m.id)} alt="" /> : Icon.leaf(22)}</div>
                <div className="grow">
                  <div className="strong ellipsis" style={{ fontSize: 15 }}>{m.name}</div>
                  <div className="small muted ellipsis">
                    {m.invoiceId ? `Billed on invoice #${invNumber(m.invoiceId)}` : `${catName(m.categoryId)} · ${formatQty(m.quantity)} ${m.unit} · ${formatDate(m.date, { month: 'short', day: 'numeric' })}`}
                  </div>
                </div>
                <div className="right">
                  <div className="small muted">{formatMoney(materialCost(m))}</div>
                  <div className="strong" style={{ fontSize: 15 }}>{formatMoney(materialPrice(m))}</div>
                </div>
              </button>
            ))}
          </>
        )}

        {tab === 'time' && (
          <>
            <div className="hero row">
              <div className="grow">
                <div className="label">Your timer</div>
                <div className="big" style={{ fontVariantNumeric: 'tabular-nums' }}>{timerHere && settings?.timer ? elapsed(settings.timer.startedAt, now) : '0:00:00'}</div>
                {settings?.timer && !timerHere && <div className="label">Running on another project</div>}
              </div>
              {timerHere ? (
                <button className="btn pill" onClick={async () => { const m = await stopTimer(); if (m) toast(`Saved ${formatHours(m)} for you`); }}>Stop</button>
              ) : (
                <button className="btn pill" disabled={!!settings?.timer} onClick={() => startTimer(id)}>Start</button>
              )}
            </div>
            {time.length === 0 && <div className="empty">No hours yet. Tap <strong>+ Time</strong> to log a day, or start the timer.</div>}
            {sortedTime.map((t) => (
              <button key={t.id} className={'item' + (t.invoiceId ? ' locked' : '')} onClick={() => go('time/' + t.id)}>
                <div className="thumb">{t.invoiceId ? Icon.lock(22) : Icon.clock(22)}</div>
                <div className="grow">
                  <div className="strong ellipsis" style={{ fontSize: 15 }}>{t.personName} · {formatHours(t.minutes)}</div>
                  <div className="small muted ellipsis">{t.invoiceId ? `Billed on invoice #${invNumber(t.invoiceId)}` : formatDate(t.date, { weekday: 'short', month: 'short', day: 'numeric' })}{t.note ? ' · ' + t.note : ''}</div>
                </div>
                <div className="strong" style={{ fontSize: 15 }}>{formatMoney(timeBill(t))}</div>
              </button>
            ))}
          </>
        )}

        {tab === 'invoices' && (
          <>
            {invoices.length === 0 && <div className="empty">No invoices yet. Tap <strong>Invoice</strong> to bill what's been logged.</div>}
            {[...invoices].sort((a, b) => b.number - a.number).map((inv) => (
              <button key={inv.id} className="item" onClick={() => go('invoice/' + inv.id)}>
                <div className="grow">
                  <div className="strong">Invoice #{inv.number}</div>
                  <div className="small muted">{formatDate(inv.issueDate)}</div>
                </div>
                <span className={'status ' + inv.status}>{inv.status[0].toUpperCase() + inv.status.slice(1)}</span>
                <div className="strong">{formatMoney(inv.totalCents)}</div>
              </button>
            ))}
          </>
        )}
      </div>

      <div className="actions">
        <div className="actions-inner grid3">
          <button className="btn" onClick={() => go(`project/${id}/material/new`)}>+ Material</button>
          <button className="btn" onClick={() => go(`project/${id}/time/new`)}>+ Time</button>
          <button className="btn primary" onClick={() => go(`project/${id}/invoice/new`)}>Invoice</button>
        </div>
      </div>

      {viewing && <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

function PhotoViewer({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const [caption, setCaption] = useState(photo.caption);
  return (
    <div className="viewer" role="dialog" aria-label="Photo">
      <div className="bar">
        <button className="navlink" onClick={async () => { await db.photos.update(photo.id, { caption }); onClose(); }}>Done</button>
        <button className="navlink" onClick={async () => { if (confirm('Delete this photo?')) { await db.photos.delete(photo.id); onClose(); } }}>Delete</button>
      </div>
      <BlobImg blob={photo.blob} alt={caption} />
      <div style={{ padding: '12px 16px calc(16px + env(safe-area-inset-bottom))' }}>
        <input className="input" aria-label="Caption" placeholder="Add a caption" value={caption} onChange={(e) => setCaption(e.target.value)} />
      </div>
    </div>
  );
}
