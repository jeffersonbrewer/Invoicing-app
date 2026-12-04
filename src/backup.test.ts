import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { AppDB, ensureSeed, newId } from './db';
import { makeBackup, restoreBackup } from './backup';

describe('backup', () => {
  it('round-trips records and photos', async () => {
    const a = new AppDB('a');
    await ensureSeed(a);
    const pid = newId();
    await a.projects.add({ id: pid, clientName: 'Henderson', clientPhone: '', clientEmail: '', address: '1420 E Maple Dr', notes: '',
      status: 'active', markupPct: null, categoryMarkups: {}, createdAt: 1, updatedAt: 1 });
    await a.photos.add({ id: newId(), projectId: pid, materialId: null, kind: 'property', blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), caption: 'Before', createdAt: 1 });
    const file = await makeBackup(a);

    const b = new AppDB('b');
    await ensureSeed(b);
    const summary = await restoreBackup(file, b);
    expect(summary.projects).toBe(1);
    expect((await b.projects.toArray())[0].clientName).toBe('Henderson');
    const photo = (await b.photos.toArray())[0];
    expect(photo.caption).toBe('Before');
    expect(new Uint8Array(await photo.blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(await b.categories.count()).toBe(await a.categories.count());
  });
});
