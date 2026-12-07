import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { KaelNichijouDB, ensureInitialData } from '@/db/database';
import { createTask } from '@/db/repositories';
import {
  buildEvaluationsCsv,
  buildExportPayload,
  importPayloadToDb,
  validateImportPayload,
} from '@/domain/exportImport';
import type { Category, SlotLog } from '@/types/models';

describe('exportImport', () => {
  it('exports and validates JSON payload, then imports cleanly into another db', async () => {
    const db1 = new KaelNichijouDB('test-export-1');
    await ensureInitialData(db1);
    await createTask({ title: 'Latihan Bunpou N3', notes: 'Bab 4' }, db1);

    const payload = await buildExportPayload(db1);
    const json = JSON.stringify(payload);
    const validation = validateImportPayload(json);

    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    const db2 = new KaelNichijouDB('test-export-2');
    await ensureInitialData(db2);
    await importPayloadToDb(db2, validation.payload, 'replace');

    const tasks = await db2.tasks.toArray();
    expect(tasks).toHaveLength(1);
    expect(tasks[0].title).toBe('Latihan Bunpou N3');

    await db1.delete();
    await db2.delete();
  });

  it('rejects malformed or incompatible JSON backups in plain Indonesian', () => {
    const badJson = validateImportPayload('{bukan json');
    expect(badJson.ok).toBe(false);

    const wrongApp = validateImportPayload(JSON.stringify({ app: 'Other', schema_version: 1, data: {} }));
    expect(wrongApp.ok).toBe(false);
  });

  it('builds UTF-8 BOM CSV escaping quotes and Japanese text properly', () => {
    const cats: Category[] = [
      {
        id: 'c1',
        name: 'Belajar',
        color: 'violet',
        icon: 'book',
        counts_toward_stats: true,
        created_at: '',
        updated_at: '',
        deleted_at: null,
        device_id: 'd1',
      },
    ];
    const logs: SlotLog[] = [
      {
        id: 'l1',
        date: '2026-03-05',
        plan_id: 'p1',
        slot_id: 's1',
        snapshot_title: 'Kanji "N3"',
        snapshot_start_time: '15:00',
        snapshot_duration_minutes: 60,
        snapshot_category_id: 'c1',
        snapshot_counts_toward_stats: true,
        status: 'done',
        notes: '漢字を20個覚えた, mantap',
        actual_duration_minutes: 55,
        created_at: '',
        updated_at: '',
        deleted_at: null,
        device_id: 'd1',
      },
    ];

    const csv = buildEvaluationsCsv(logs, cats);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Kanji ""N3"""');
    expect(csv).toContain('"漢字を20個覚えた, mantap"');
    expect(csv).toContain('Selesai');
  });
});
