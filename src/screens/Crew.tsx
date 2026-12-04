import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, newId } from '../db';
import { centsToInput, formatMoney, parseMoney } from '../money';
import { BackLink, Icon, NavBar, TabBar, go, toast } from '../ui';

export function CrewList() {
  const data = useLiveQuery(async () => {
    const [people, time] = await Promise.all([db.people.orderBy('sort').toArray(), db.timeEntries.toArray()]);
    const year = String(new Date().getFullYear());
    const hrs = new Map<string, number>();
    for (const t of time) if (t.date.startsWith(year)) hrs.set(t.personId, (hrs.get(t.personId) ?? 0) + t.minutes);
    return { people, hrs };
  }, []);
  if (!data) return null;
  const active = data.people.filter((p) => p.active);
  const inactive = data.people.filter((p) => !p.active);
  const Row = ({ p }: { p: (typeof data.people)[number] }) => (
    <button className="item" onClick={() => go('crew/' + p.id)} style={{ padding: '12px 14px' }}>
      <div className="thumb" style={{ width: 44, height: 44, borderRadius: 22, background: p.isOwner ? 'var(--green)' : '#DCE7DF', color: p.isOwner ? '#fff' : 'var(--green)', fontWeight: 700 }}>
        {p.isOwner ? 'You' : p.name.slice(0, 1).toUpperCase()}
      </div>
      <div className="grow">
        <div className="strong">{p.name}</div>
        <div className="small muted ellipsis">{[p.note, `${Math.round((data.hrs.get(p.id) ?? 0) / 60)} hrs this year`].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="right small">
        {!p.isOwner && <div className="muted">Pay {formatMoney(p.payRateCents, { showCents: false })}</div>}
        <div className="strong" style={{ fontSize: p.isOwner ? 16 : 14 }}>Bill {formatMoney(p.billRateCents, { showCents: false })}</div>
      </div>
    </button>
  );
  return (
    <div className="screen">
      <div className="header">
        <h1>Crew</h1>
        <button className="btn primary pill" onClick={() => go('crew/new')}>{Icon.plus()}Add</button>
      </div>
      <p className="pad muted" style={{ margin: '0 0 14px', fontSize: 14 }}>Pay is what you pay them per hour. Bill is what the client is charged. Clients only ever see the bill rate.</p>
      <div className="pad stack">
        {active.map((p) => <Row key={p.id} p={p} />)}
        {inactive.length > 0 && <div className="label" style={{ marginTop: 12 }}>No longer working with</div>}
        {inactive.map((p) => <Row key={p.id} p={p} />)}
      </div>
      <TabBar active="crew" />
    </div>
  );
}

export function PersonForm({ id }: { id: string | null }) {
  const existing = useLiveQuery(async () => (id ? await db.people.get(id) : undefined), [id]);
  const [f, setF] = useState({ name: '', phone: '', note: '', pay: '', bill: '', active: true });
  const [loaded, setLoaded] = useState(!id);
  useEffect(() => {
    if (existing && !loaded) {
      setF({ name: existing.name, phone: existing.phone, note: existing.note, pay: centsToInput(existing.payRateCents), bill: centsToInput(existing.billRateCents), active: existing.active });
      setLoaded(true);
    }
  }, [existing, loaded]);
  if (!loaded) return null;
  const isOwner = !!existing?.isOwner;

  async function save() {
    if (!f.name.trim()) { toast('Add a name.'); return; }
    const pay = isOwner ? 0 : parseMoney(f.pay);
    const bill = parseMoney(f.bill);
    if (pay === null || bill === null) { toast('Enter both hourly rates.'); return; }
    const fields = { name: f.name.trim(), phone: f.phone.trim(), note: f.note.trim(), payRateCents: pay, billRateCents: bill, active: f.active };
    if (id) await db.people.update(id, fields);
    else await db.people.add({ id: newId(), isOwner: false, sort: Date.now(), ...fields });
    go('crew', true);
  }

  return (
    <div className="screen no-tabs">
      <NavBar title={id ? (isOwner ? 'Your rate' : 'Edit crew member') : 'Add crew member'} left={<BackLink to="crew" label="Cancel" />} right={<button className="navlink bold" onClick={save}>Save</button>} />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="field"><label htmlFor="c-name">Name</label><input id="c-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus={!id} /></div>
        {!isOwner && <div className="field"><label htmlFor="c-phone">Phone</label><input id="c-phone" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>}
        <div className="field"><label htmlFor="c-note">What they do (optional)</label><input id="c-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Stone and irrigation" /></div>
        <div className={isOwner ? '' : 'grid2'}>
          {!isOwner && <div className="field"><label htmlFor="c-pay">You pay per hour</label><input id="c-pay" inputMode="decimal" value={f.pay} onChange={(e) => setF({ ...f, pay: e.target.value })} placeholder="$0.00" /></div>}
          <div className="field"><label htmlFor="c-bill">Client is billed per hour</label><input id="c-bill" inputMode="decimal" value={f.bill} onChange={(e) => setF({ ...f, bill: e.target.value })} placeholder="$0.00" /></div>
        </div>
        <div className="hint">New rates apply to hours logged from now on. Past hours keep their rates.</div>
        {id && !isOwner && (
          <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Still working with them (shows when logging time)</label>
        )}
      </div>
    </div>
  );
}
