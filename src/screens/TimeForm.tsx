import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, localDate, newId, today } from '../db';
import { formatHours, formatMoney, parseNumber } from '../money';
import { timeBill, timePay } from '../pricing';
import { touchProject } from '../store';
import { BackLink, Icon, NavBar, go, toast } from '../ui';

function yesterday(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDate(d);
}

function Stepper({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const n = parseNumber(value) ?? 0;
  const step = (d: number) => onChange(String(Math.max(0, Math.round((n + d) * 4) / 4)));
  return (
    <div className="stepper">
      <button type="button" aria-label={`Less time for ${label}`} onClick={() => step(-0.5)}>−</button>
      <input aria-label={`Hours for ${label}`} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" aria-label={`More time for ${label}`} onClick={() => step(0.5)}>+</button>
    </div>
  );
}

export default function TimeForm({ projectId: newFor, id }: { projectId: string | null; id: string | null }) {
  const existing = useLiveQuery(async () => (id ? await db.timeEntries.get(id) : undefined), [id]);
  const projectId = newFor ?? existing?.projectId ?? null;
  const ctx = useLiveQuery(async () => {
    if (!projectId) return null;
    const [project, people] = await Promise.all([db.projects.get(projectId), db.people.orderBy('sort').toArray()]);
    return { project, people: people.filter((p) => p.active || p.id === existing?.personId) };
  }, [projectId, existing?.personId]);

  const [date, setDate] = useState(today());
  const [hours, setHours] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded || !ctx) return;
    if (id) {
      if (!existing) return;
      setDate(existing.date);
      setHours({ [existing.personId]: String(existing.minutes / 60) });
      setChecked({ [existing.personId]: true });
      setNote(existing.note);
    }
    setLoaded(true);
  }, [ctx, existing, id, loaded]);

  if (!ctx || !loaded) return null;
  if (!ctx.project) return <div className="empty">This project was deleted.</div>;
  const backTo = 'project/' + ctx.project.id;
  const people = id && existing ? ctx.people.filter((p) => p.id === existing.personId) : ctx.people;

  const chosen = people
    .filter((p) => checked[p.id])
    .map((p) => ({ p, minutes: Math.round((parseNumber(hours[p.id] ?? '') ?? 0) * 60) }))
    .filter((x) => x.minutes > 0);
  const rates = (p: (typeof people)[number]) =>
    id && existing ? { payRateCents: existing.payRateCents, billRateCents: existing.billRateCents } : { payRateCents: p.payRateCents, billRateCents: p.billRateCents };
  const totalMin = chosen.reduce((s, x) => s + x.minutes, 0);
  const payTotal = chosen.reduce((s, x) => s + timePay({ minutes: x.minutes, ...rates(x.p) }), 0);
  const billTotal = chosen.reduce((s, x) => s + timeBill({ minutes: x.minutes, ...rates(x.p) }), 0);

  async function save() {
    if (chosen.length === 0) { toast('Tick who worked and enter their hours.'); return; }
    const pid = ctx!.project!.id;
    if (id && existing) {
      await db.timeEntries.update(id, { date, minutes: chosen[0].minutes, note: note.trim() });
    } else {
      await db.timeEntries.bulkAdd(chosen.map(({ p, minutes }) => ({
        id: newId(), projectId: pid, personId: p.id, date, minutes, note: note.trim(), payRateCents: p.payRateCents,
        billRateCents: p.billRateCents, personName: p.name, isOwner: p.isOwner, invoiceId: null, createdAt: Date.now(),
      })));
    }
    await touchProject(pid);
    go(backTo, true);
  }

  async function remove() {
    if (!id || !confirm('Delete these hours?')) return;
    await db.timeEntries.delete(id);
    go(backTo, true);
  }

  if (existing?.invoiceId) {
    return (
      <div className="screen no-tabs">
        <NavBar title="Time" left={<BackLink to={backTo} label="Back" />} />
        <div className="pad stack" style={{ marginTop: 8 }}>
          <div className="card pad16 stack">
            <div className="strong" style={{ fontSize: 18 }}>{existing.personName} · {formatHours(existing.minutes)}</div>
            <div className="muted">{existing.date}{existing.note ? ' · ' + existing.note : ''}</div>
            <div className="row"><span className="grow">Billed</span><span className="strong">{formatMoney(timeBill(existing))}</span></div>
          </div>
          <div className="tint row">{Icon.lock()}<span>These hours are on an invoice, so they can't be changed. Delete the draft invoice to edit them.</span></div>
        </div>
      </div>
    );
  }

  return (
    <div className="screen no-tabs">
      <NavBar title={id ? 'Edit time' : 'Log time'} left={<BackLink to={backTo} label="Cancel" />} right={<button className="navlink bold" onClick={save}>Save</button>} />
      <div className="pad stack" style={{ marginTop: 4 }}>
        <div className="muted">{ctx.project.clientName}</div>
        <div>
          <div className="label">Date</div>
          <div className="chips">
            <button type="button" className={'chip' + (date === today() ? ' on' : '')} onClick={() => setDate(today())}>Today</button>
            <button type="button" className={'chip' + (date === yesterday() ? ' on' : '')} onClick={() => setDate(yesterday())}>Yesterday</button>
            <input type="date" aria-label="Pick a date" className="chip" value={date} onChange={(e) => setDate(e.target.value || today())} style={{ minWidth: 150 }} />
          </div>
        </div>

        <div>
          <div className="label">{id ? 'Hours' : 'Who worked, and how long'}</div>
          <div className="list">
            {people.map((p) => (
              <div key={p.id} className="list-row" style={{ cursor: 'default' }}>
                {!id && (
                  <input type="checkbox" aria-label={p.name} checked={!!checked[p.id]} style={{ width: 22, height: 22, accentColor: 'var(--green)' }}
                    onChange={(e) => {
                      setChecked({ ...checked, [p.id]: e.target.checked });
                      if (e.target.checked && !hours[p.id]) setHours({ ...hours, [p.id]: p.isOwner ? '1' : '8' });
                    }} />
                )}
                <div className="grow">
                  <div className="strong">{p.name}</div>
                  <div className="small muted">{p.isOwner ? `Bill ${formatMoney(p.billRateCents, { showCents: false })}/hr` : `Pay ${formatMoney(p.payRateCents, { showCents: false })} · Bill ${formatMoney(p.billRateCents, { showCents: false })}`}</div>
                </div>
                {checked[p.id] ? (
                  <Stepper label={p.name} value={hours[p.id] ?? ''} onChange={(v) => setHours({ ...hours, [p.id]: v })} />
                ) : (
                  <span className="muted">—</span>
                )}
              </div>
            ))}
          </div>
          {!id && people.length <= 1 && <div className="hint">Add your crew under the Crew tab to log their hours here.</div>}
        </div>

        <div className="field"><label htmlFor="t-note">Note (optional)</label><input id="t-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Set flagstone path" /></div>

        {chosen.length > 0 && (
          <div className="tint row small" style={{ justifyContent: 'space-between' }}>
            <span>{formatHours(totalMin)}</span>
            {payTotal > 0 && <span>You pay {formatMoney(payTotal)}</span>}
            <span className="strong">Client {formatMoney(billTotal)}</span>
          </div>
        )}
        {id && <button className="btn danger block" style={{ marginTop: 16 }} onClick={remove}>Delete these hours</button>}
      </div>
    </div>
  );
}
