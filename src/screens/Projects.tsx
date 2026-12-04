import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type ProjectStatus } from '../db';
import { formatMoney } from '../money';
import { materialPrice, timeBill } from '../pricing';
import { BlobImg, Icon, Seg, TabBar, go, relativeDay } from '../ui';

function isIosBrowserNotInstalled(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && 'ontouchend' in document);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone || window.matchMedia('(display-mode: standalone)').matches;
  return ios && !standalone;
}

export default function Projects() {
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem('hideInstall') === '1');
  const data = useLiveQuery(async () => {
    const [projects, materials, time, photos, settings] = await Promise.all([
      db.projects.toArray(),
      db.materials.filter((m) => !m.invoiceId).toArray(),
      db.timeEntries.filter((t) => !t.invoiceId).toArray(),
      db.photos.filter((p) => p.kind === 'property').toArray(),
      db.settings.get('app'),
    ]);
    const unbilled = new Map<string, number>();
    for (const m of materials) unbilled.set(m.projectId, (unbilled.get(m.projectId) ?? 0) + materialPrice(m));
    for (const t of time) unbilled.set(t.projectId, (unbilled.get(t.projectId) ?? 0) + timeBill(t));
    const cover = new Map<string, Blob>();
    for (const p of photos.sort((a, b) => a.createdAt - b.createdAt)) if (!cover.has(p.projectId)) cover.set(p.projectId, p.blob);
    return { projects, unbilled, cover, settings };
  }, []);

  if (!data) return null;
  const list = data.projects.filter((p) => p.status === status).sort((a, b) => b.updatedAt - a.updatedAt);
  const active = data.projects.filter((p) => p.status === 'active');
  const activeUnbilled = active.reduce((s, p) => s + (data.unbilled.get(p.id) ?? 0), 0);
  const lastBackup = data.settings?.lastBackupAt ?? null;
  const backupDue = data.projects.length > 0 && (!lastBackup || Date.now() - lastBackup > 30 * 86_400_000);

  return (
    <div className="screen">
      <div className="header">
        <h1>Projects</h1>
        <button className="btn primary pill" onClick={() => go('project/new')}>{Icon.plus()}New</button>
      </div>
      <div className="pad stack">
        {isIosBrowserNotInstalled() && !hideInstall && (
          <div className="tint">
            <div className="strong">Install this app</div>
            <div className="small" style={{ marginTop: 4 }}>Tap the Share button in Safari, then "Add to Home Screen." Once installed it works without signal, and your data stays safely on this device.</div>
            <button className="linkbtn" onClick={() => { localStorage.setItem('hideInstall', '1'); setHideInstall(true); }}>Hide this</button>
          </div>
        )}
        {backupDue && (
          <button className="warn row" style={{ textAlign: 'left', width: '100%', cursor: 'pointer' }} onClick={() => go('settings')}>
            <span className="clay">{Icon.cloud(24)}</span>
            <span className="grow">
              <span className="strong" style={{ display: 'block' }}>Time for a backup</span>
              <span className="small muted">{lastBackup ? `Last one was ${relativeDay(lastBackup)}.` : 'You have never saved a backup.'} Tap to save one.</span>
            </span>
          </button>
        )}
        <Seg value={status} onChange={setStatus} label="Show" options={[['active', 'Active'], ['invoiced', 'Invoiced'], ['archived', 'Archived']]} />
        {status === 'active' && active.length > 0 && (
          <div className="hero row">
            <div className="grow">
              <div className="label">Not yet billed, all active jobs</div>
              <div className="big">{formatMoney(activeUnbilled, { showCents: false })}</div>
            </div>
            <div className="label right">{active.length} job{active.length === 1 ? '' : 's'}</div>
          </div>
        )}
        {list.length === 0 && (
          <div className="empty">
            {status === 'active' ? <>No active projects yet.<br />Tap <strong>New</strong> to start one.</> : `No ${status} projects.`}
          </div>
        )}
        {list.map((p) => {
          const u = data.unbilled.get(p.id) ?? 0;
          return (
            <button key={p.id} className="item" onClick={() => go('project/' + p.id)}>
              <div className="thumb lg">{data.cover.get(p.id) ? <BlobImg blob={data.cover.get(p.id)} alt="" /> : Icon.leaf()}</div>
              <div className="grow">
                <div className="strong ellipsis" style={{ fontSize: 17 }}>{p.clientName || 'Untitled'}</div>
                <div className="muted ellipsis" style={{ fontSize: 14, marginTop: 2 }}>{p.address.split('\n')[0] || 'No address'}</div>
                <div className="muted small" style={{ marginTop: 6 }}>Updated {relativeDay(p.updatedAt)}</div>
              </div>
              {u > 0 && (
                <div className="right">
                  <div className="strong clay" style={{ fontSize: 17 }}>{formatMoney(u, { showCents: false })}</div>
                  <div className="muted" style={{ fontSize: 12 }}>unbilled</div>
                </div>
              )}
            </button>
          );
        })}
      </div>
      <TabBar active="projects" />
    </div>
  );
}
