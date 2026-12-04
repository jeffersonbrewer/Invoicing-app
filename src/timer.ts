import { db, localDate, newId } from './db';
import { touchProject } from './store';

/** Round to the nearest quarter hour, at least 15 minutes. */
export function roundMinutes(ms: number): number {
  return Math.max(15, Math.round(ms / 60000 / 15) * 15);
}

export async function startTimer(projectId: string): Promise<void> {
  await db.settings.update('app', { timer: { projectId, startedAt: Date.now() } });
}

/** Stop the timer and save her time as an entry. Returns the minutes saved. */
export async function stopTimer(): Promise<number | null> {
  const s = await db.settings.get('app');
  if (!s?.timer) return null;
  const owner = (await db.people.toArray()).find((p) => p.isOwner);
  const minutes = roundMinutes(Date.now() - s.timer.startedAt);
  if (owner) {
    await db.timeEntries.add({
      id: newId(), projectId: s.timer.projectId, personId: owner.id, date: localDate(new Date(s.timer.startedAt)), minutes,
      note: '', payRateCents: owner.payRateCents, billRateCents: owner.billRateCents, personName: owner.name, isOwner: true,
      invoiceId: null, createdAt: Date.now(),
    });
    await touchProject(s.timer.projectId);
  }
  await db.settings.update('app', { timer: null });
  return minutes;
}

export function elapsed(startedAt: number, now: number): string {
  const sec = Math.max(0, Math.floor((now - startedAt) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
