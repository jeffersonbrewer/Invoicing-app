import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, newId, type Project, type ProjectStatus } from '../db';
import { parseNumber } from '../money';
import { deleteProject } from '../store';
import { BackLink, NavBar, Seg, go, toast } from '../ui';

export default function ProjectForm({ id }: { id: string | null }) {
  const existing = useLiveQuery(async () => (id ? await db.projects.get(id) : undefined), [id]);
  const categories = useLiveQuery(() => db.categories.orderBy('sort').toArray(), []);
  const [form, setForm] = useState({ clientName: '', clientPhone: '', clientEmail: '', address: '', notes: '', status: 'active' as ProjectStatus, markup: '', catMarkups: {} as Record<string, string> });
  const [loaded, setLoaded] = useState(!id);
  const [showMarkup, setShowMarkup] = useState(false);

  useEffect(() => {
    if (existing && !loaded) {
      setForm({
        clientName: existing.clientName, clientPhone: existing.clientPhone, clientEmail: existing.clientEmail, address: existing.address,
        notes: existing.notes, status: existing.status, markup: existing.markupPct === null ? '' : String(existing.markupPct),
        catMarkups: Object.fromEntries(Object.entries(existing.categoryMarkups).map(([k, v]) => [k, String(v)])),
      });
      setShowMarkup(existing.markupPct !== null || Object.keys(existing.categoryMarkups).length > 0);
      setLoaded(true);
    }
  }, [existing, loaded]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  async function save() {
    if (!form.clientName.trim()) { toast('Add a client name first.'); return; }
    const catMarkups: Record<string, number> = {};
    for (const [k, v] of Object.entries(form.catMarkups)) { const n = parseNumber(v); if (n !== null) catMarkups[k] = n; }
    const fields = {
      clientName: form.clientName.trim(), clientPhone: form.clientPhone.trim(), clientEmail: form.clientEmail.trim(), address: form.address.trim(),
      notes: form.notes, status: form.status, markupPct: parseNumber(form.markup), categoryMarkups: catMarkups, updatedAt: Date.now(),
    };
    if (id) {
      await db.projects.update(id, fields);
      go('project/' + id, true);
    } else {
      const p: Project = { id: newId(), createdAt: Date.now(), ...fields };
      await db.projects.add(p);
      go('project/' + p.id, true);
    }
  }

  async function remove() {
    if (!id) return;
    if (!confirm('Delete this project with all its photos, materials, time and invoices? This cannot be undone.')) return;
    await deleteProject(id);
    go('', true);
  }

  if (!loaded) return null;
  return (
    <div className="screen no-tabs">
      <NavBar
        title={id ? 'Edit project' : 'New project'}
        left={<BackLink to={id ? 'project/' + id : ''} label="Cancel" />}
        right={<button className="navlink bold" onClick={save}>Save</button>}
      />
      <div className="pad stack" style={{ marginTop: 8 }}>
        <div className="field"><label htmlFor="p-name">Client name</label><input id="p-name" value={form.clientName} onChange={set('clientName')} autoFocus={!id} placeholder="e.g. Henderson" /></div>
        <div className="field"><label htmlFor="p-addr">Property address</label><textarea id="p-addr" value={form.address} onChange={set('address')} rows={2} style={{ minHeight: 64 }} /></div>
        <div className="grid2">
          <div className="field"><label htmlFor="p-phone">Phone</label><input id="p-phone" type="tel" value={form.clientPhone} onChange={set('clientPhone')} /></div>
          <div className="field"><label htmlFor="p-email">Email</label><input id="p-email" type="email" value={form.clientEmail} onChange={set('clientEmail')} /></div>
        </div>
        <div className="field"><label htmlFor="p-notes">Notes (only you see these)</label><textarea id="p-notes" value={form.notes} onChange={set('notes')} /></div>
        {id && (
          <div>
            <div className="label">Status</div>
            <Seg value={form.status} onChange={(v) => setForm({ ...form, status: v })} options={[['active', 'Active'], ['invoiced', 'Invoiced'], ['archived', 'Archived']]} />
          </div>
        )}
        {!showMarkup ? (
          <button className="linkbtn" style={{ textAlign: 'left' }} onClick={() => setShowMarkup(true)}>Use a different markup for this job…</button>
        ) : (
          <div className="card pad16 stack">
            <div className="strong">Markup for this job</div>
            <div className="small muted">Leave blank to use your usual markups from Settings.</div>
            <div className="field"><label htmlFor="p-mk">Everything on this job (%)</label><input id="p-mk" inputMode="decimal" value={form.markup} onChange={set('markup')} placeholder="Usual" /></div>
            <div className="grid2">
              {categories?.map((c) => (
                <div className="field" key={c.id}>
                  <label htmlFor={'pc-' + c.id}>{c.name} (%)</label>
                  <input id={'pc-' + c.id} inputMode="decimal" placeholder="Usual" value={form.catMarkups[c.id] ?? ''}
                    onChange={(e) => setForm({ ...form, catMarkups: { ...form.catMarkups, [c.id]: e.target.value } })} />
                </div>
              ))}
            </div>
          </div>
        )}
        {id && <button className="btn danger block" style={{ marginTop: 24 }} onClick={remove}>Delete project</button>}
      </div>
    </div>
  );
}
