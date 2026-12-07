import { describe, expect, it } from 'vitest';
import {
  evaluateAccessCodeStrength,
  hashAccessCode,
  mergeEntityLists,
} from '@/domain/syncEngine';
import type { Task } from '@/types/models';

function makeTask(
  id: string,
  title: string,
  updatedAt: string,
  deletedAt: string | null = null,
  deviceId = 'dev-a'
): Task {
  return {
    id,
    title,
    notes: '',
    due_date: null,
    priority: 'medium',
    completed: false,
    completed_at: null,
    category_id: null,
    created_at: '2026-03-01T00:00:00.000Z',
    updated_at: updatedAt,
    deleted_at: deletedAt,
    device_id: deviceId,
  };
}

describe('syncEngine', () => {
  it('merges entity lists using last-write-wins and propagates soft deletes', () => {
    const local: Task[] = [
      makeTask('1', 'Judul Lama', '2026-03-01T10:00:00.000Z'),
      makeTask('2', 'Tetap Lokal', '2026-03-02T12:00:00.000Z'),
      makeTask('3', 'Dihapus Di Remote', '2026-03-01T09:00:00.000Z'),
    ];
    const remote: Task[] = [
      makeTask('1', 'Judul Baru', '2026-03-01T11:00:00.000Z', null, 'dev-b'),
      makeTask('2', 'Versi Usang', '2026-03-02T08:00:00.000Z', null, 'dev-b'),
      makeTask('3', 'Dihapus Di Remote', '2026-03-01T15:00:00.000Z', '2026-03-01T15:00:00.000Z', 'dev-b'),
      makeTask('4', 'Dari HP', '2026-03-03T00:00:00.000Z', null, 'dev-b'),
    ];

    const merged = mergeEntityLists(local, remote);
    const byId = new Map(merged.map((t) => [t.id, t]));

    expect(byId.get('1')?.title).toBe('Judul Baru');
    expect(byId.get('2')?.title).toBe('Tetap Lokal');
    expect(byId.get('3')?.deleted_at).toBe('2026-03-01T15:00:00.000Z');
    expect(byId.get('4')?.title).toBe('Dari HP');
  });

  it('evaluates access code strength and warns under 8 chars', () => {
    const shortRes = evaluateAccessCodeStrength('Kael');
    expect(shortRes.level).toBe('short');
    expect(shortRes.warning).toBeTruthy();

    const modRes = evaluateAccessCodeStrength('kaelnichijou');
    expect(modRes.level).toBe('moderate');
    expect(modRes.warning).toBeNull();

    const strongRes = evaluateAccessCodeStrength('kopi malam belajar kanji');
    expect(strongRes.level).toBe('strong');
    expect(strongRes.warning).toBeNull();
  });

  it('hashes access codes deterministically as SHA-256 hex', async () => {
    const h1 = await hashAccessCode('Kael-2026');
    const h2 = await hashAccessCode('Kael-2026');
    const h3 = await hashAccessCode('Different');
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
