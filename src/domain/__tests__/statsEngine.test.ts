import { describe, expect, it } from 'vitest';
import {
  computeCategoryBreakdown,
  computeDaySummary,
  computeMostSkippedSlots,
  computePeriodStats,
  computeStreak,
  searchNoteHistory,
  type DaySummary,
} from '@/domain/statsEngine';
import { resolveDaySchedule } from '@/domain/scheduleEngine';
import type {
  Category,
  DayOverride,
  SchedulePlan,
  SlotLog,
  TemplateSlot,
  TemplateVersion,
} from '@/types/models';

const base = {
  created_at: '2026-03-01T00:00:00.000Z',
  updated_at: '2026-03-01T00:00:00.000Z',
  deleted_at: null,
  device_id: 'dev-1',
};

const categories: Category[] = [
  { ...base, id: 'cat-study', name: 'Belajar', color: 'violet', icon: 'book', counts_toward_stats: true },
  { ...base, id: 'cat-rest', name: 'Istirahat', color: 'slate', icon: 'coffee', counts_toward_stats: false },
];

const versions: TemplateVersion[] = [
  { ...base, id: 'v1', template_id: 't1', effective_from: '2026-03-01' },
];

const templateSlots: TemplateSlot[] = [
  {
    ...base,
    id: 's1',
    template_id: 't1',
    version_id: 'v1',
    start_time: '09:00',
    duration_minutes: 60,
    title: 'Bunpou',
    category_id: 'cat-study',
    color: null,
    icon: null,
    sort_order: 0,
  },
  {
    ...base,
    id: 's2',
    template_id: 't1',
    version_id: 'v1',
    start_time: '12:00',
    duration_minutes: 30,
    title: 'Istirahat',
    category_id: 'cat-rest',
    color: null,
    icon: null,
    sort_order: 1,
  },
  {
    ...base,
    id: 's3',
    template_id: 't1',
    version_id: 'v1',
    start_time: '15:00',
    duration_minutes: 60,
    title: 'Kanji',
    category_id: 'cat-study',
    color: null,
    icon: null,
    sort_order: 2,
  },
];

const plans: SchedulePlan[] = [
  {
    ...base,
    id: 'p1',
    name: 'N3 Plan',
    start_date: '2026-03-01',
    end_date: '2026-03-10',
    default_template_id: 't1',
    weekday_template_ids: {},
    active: true,
  },
];

function makeLog(
  id: string,
  date: string,
  slotId: string,
  title: string,
  startTime: string,
  status: SlotLog['status'],
  counts = true,
  notes = ''
): SlotLog {
  return {
    ...base,
    id,
    date,
    plan_id: 'p1',
    slot_id: slotId,
    snapshot_title: title,
    snapshot_start_time: startTime,
    snapshot_duration_minutes: 60,
    snapshot_category_id: counts ? 'cat-study' : 'cat-rest',
    snapshot_counts_toward_stats: counts,
    status,
    notes,
    actual_duration_minutes: null,
  };
}

describe('statsEngine', () => {
  it('excludes Rest category slots and distinguishes not_evaluated vs 0% evaluated', () => {
    const resolved = resolveDaySchedule({
      date: '2026-03-01',
      plans,
      versions,
      templateSlots,
      overrides: [],
      logs: [],
      categories,
    });

    const notEval = computeDaySummary(resolved, []);
    expect(notEval.state).toBe('not_evaluated');
    expect(notEval.completionPercent).toBeNull();

    const logsZero: SlotLog[] = [
      makeLog('l1', '2026-03-01', 's1', 'Bunpou', '09:00', 'skipped', true),
      makeLog('l2', '2026-03-01', 's2', 'Istirahat', '12:00', 'done', false),
      makeLog('l3', '2026-03-01', 's3', 'Kanji', '15:00', 'skipped', true),
    ];
    const zeroEval = computeDaySummary(resolved, logsZero);
    expect(zeroEval.state).toBe('evaluated');
    expect(zeroEval.completionPercent).toBe(0);
    expect(zeroEval.restCount).toBe(1);

    // 1 done + 1 partial = 1.5 / 2 = 75%, ignoring skipped Rest
    const logs75: SlotLog[] = [
      makeLog('l1', '2026-03-01', 's1', 'Bunpou', '09:00', 'done', true),
      makeLog('l2', '2026-03-01', 's2', 'Istirahat', '12:00', 'skipped', false),
      makeLog('l3', '2026-03-01', 's3', 'Kanji', '15:00', 'partial', true),
    ];
    const eval75 = computeDaySummary(resolved, logs75);
    expect(eval75.completionPercent).toBe(75);
  });

  it('preserves streak across holiday days and unevaluated today', () => {
    const summaries = new Map<string, DaySummary>();
    summaries.set('2026-03-01', {
      date: '2026-03-01',
      state: 'evaluated',
      totalEligibleSlots: 2,
      doneCount: 2,
      partialCount: 0,
      skippedCount: 0,
      restCount: 0,
      completionPercent: 100,
      feedbackMessage: '',
    });
    summaries.set('2026-03-02', {
      date: '2026-03-02',
      state: 'holiday',
      totalEligibleSlots: 0,
      doneCount: 0,
      partialCount: 0,
      skippedCount: 0,
      restCount: 0,
      completionPercent: null,
      feedbackMessage: '',
    });
    summaries.set('2026-03-03', {
      date: '2026-03-03',
      state: 'evaluated',
      totalEligibleSlots: 2,
      doneCount: 1,
      partialCount: 1,
      skippedCount: 0,
      restCount: 0,
      completionPercent: 75,
      feedbackMessage: '',
    });
    summaries.set('2026-03-04', {
      date: '2026-03-04',
      state: 'not_evaluated',
      totalEligibleSlots: 2,
      doneCount: 0,
      partialCount: 0,
      skippedCount: 0,
      restCount: 0,
      completionPercent: null,
      feedbackMessage: '',
    });

    const streak = computeStreak('2026-03-04', summaries, 70, 10);
    expect(streak.currentStreak).toBe(2);
    expect(streak.longestStreak).toBe(2);
  });

  it('identifies most skipped slots, category breakdown, and searches Japanese notes', () => {
    const logs: SlotLog[] = [
      makeLog('a1', '2026-03-01', 's1', 'Bunpou', '09:00', 'done', true, 'Bahas ～ている'),
      makeLog('a2', '2026-03-01', 's3', 'Kanji', '15:00', 'skipped', true),
      makeLog('a3', '2026-03-02', 's3', 'Kanji', '15:00', 'skipped', true),
      makeLog('a4', '2026-03-03', 's3', 'Kanji', '15:00', 'done', true, 'Hafal 15 kanji'),
    ];

    const skipped = computeMostSkippedSlots(logs);
    expect(skipped[0].title).toBe('Kanji');
    expect(skipped[0].skippedCount).toBe(2);
    expect(skipped[0].totalLoggedDays).toBe(3);

    const cats = computeCategoryBreakdown(logs, categories);
    expect(cats[0].category_name).toBe('Belajar');
    expect(cats[0].completionPercent).toBe(50); // 2 done / 4 total

    const notes = searchNoteHistory(logs, 'ている', '');
    expect(notes).toHaveLength(1);
    expect(notes[0].id).toBe('a1');
  });

  it('computes period stats with holiday excluded', () => {
    const overrides: DayOverride[] = [
      { ...base, id: 'ov1', date: '2026-03-02', kind: 'holiday', note: 'Libur', patch: null },
    ];
    const logs: SlotLog[] = [
      makeLog('l1', '2026-03-01', 's1', 'Bunpou', '09:00', 'done', true),
      makeLog('l2', '2026-03-01', 's3', 'Kanji', '15:00', 'done', true),
    ];

    const stats = computePeriodStats({
      startDate: '2026-03-01',
      endDate: '2026-03-03',
      todayStr: '2026-03-03',
      streakThreshold: 70,
      plans,
      versions,
      templateSlots,
      overrides,
      logs,
      categories,
    });

    expect(stats.holidayCount).toBe(1);
    expect(stats.eligibleDaysCount).toBe(2);
    expect(stats.evaluatedDaysCount).toBe(1);
    expect(stats.overallPercent).toBe(100);
  });
});
