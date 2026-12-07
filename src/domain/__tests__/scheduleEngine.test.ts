import { describe, expect, it } from 'vitest';
import {
  checkPlansOverlap,
  detectSlotConflicts,
  getNextUpcomingSlot,
  getPlanProgress,
  resolveDaySchedule,
} from '@/domain/scheduleEngine';
import type {
  Category,
  DayOverride,
  SchedulePlan,
  SlotLog,
  TemplateSlot,
  TemplateVersion,
} from '@/types/models';

const baseFields = {
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  device_id: 'dev-1',
};

const categories: Category[] = [
  { ...baseFields, id: 'cat-study', name: 'Belajar', color: 'violet', icon: 'book', counts_toward_stats: true },
  { ...baseFields, id: 'cat-rest', name: 'Istirahat', color: 'slate', icon: 'coffee', counts_toward_stats: false },
];

const versions: TemplateVersion[] = [
  { ...baseFields, id: 'ver-1', template_id: 'tpl-weekday', effective_from: '2026-03-01' },
  { ...baseFields, id: 'ver-2', template_id: 'tpl-weekday', effective_from: '2026-03-10' },
  { ...baseFields, id: 'ver-wknd', template_id: 'tpl-weekend', effective_from: '2026-03-01' },
];

const templateSlots: TemplateSlot[] = [
  {
    ...baseFields,
    id: 'slot-1',
    template_id: 'tpl-weekday',
    version_id: 'ver-1',
    start_time: '09:00',
    duration_minutes: 60,
    title: 'Bunpou 文法',
    category_id: 'cat-study',
    color: null,
    icon: null,
    sort_order: 0,
  },
  {
    ...baseFields,
    id: 'slot-2',
    template_id: 'tpl-weekday',
    version_id: 'ver-1',
    start_time: '12:00',
    duration_minutes: 60,
    title: 'Istirahat Siang',
    category_id: 'cat-rest',
    color: null,
    icon: null,
    sort_order: 1,
  },
  {
    ...baseFields,
    id: 'slot-1-v2',
    template_id: 'tpl-weekday',
    version_id: 'ver-2',
    start_time: '10:00',
    duration_minutes: 90,
    title: 'Kanji 漢字',
    category_id: 'cat-study',
    color: null,
    icon: null,
    sort_order: 0,
  },
  {
    ...baseFields,
    id: 'slot-wknd',
    template_id: 'tpl-weekend',
    version_id: 'ver-wknd',
    start_time: '10:30',
    duration_minutes: 45,
    title: 'Membaca Santai',
    category_id: 'cat-study',
    color: null,
    icon: null,
    sort_order: 0,
  },
];

const plans: SchedulePlan[] = [
  {
    ...baseFields,
    id: 'plan-n3',
    name: 'Persiapan JLPT N3',
    start_date: '2026-03-01',
    end_date: '2026-04-29',
    default_template_id: 'tpl-weekday',
    weekday_template_ids: { '0': 'tpl-weekend', '6': 'tpl-weekend' },
    active: true,
  },
];

describe('scheduleEngine', () => {
  it('resolves template versions by effective_from without altering past dates', () => {
    // 2026-03-05 (Thursday) -> uses ver-1
    const march5 = resolveDaySchedule({
      date: '2026-03-05',
      plans,
      versions,
      templateSlots,
      overrides: [],
      logs: [],
      categories,
    });
    expect(march5.slots.map((s) => s.title)).toEqual(['Bunpou 文法', 'Istirahat Siang']);
    expect(march5.slots[1].counts_toward_stats).toBe(false);

    // 2026-03-11 (Wednesday) -> uses ver-2
    const march11 = resolveDaySchedule({
      date: '2026-03-11',
      plans,
      versions,
      templateSlots,
      overrides: [],
      logs: [],
      categories,
    });
    expect(march11.slots.map((s) => s.title)).toEqual(['Kanji 漢字']);
  });

  it('applies per-weekday template on Saturday/Sunday', () => {
    // 2026-03-07 is Saturday ('6')
    const sat = resolveDaySchedule({
      date: '2026-03-07',
      plans,
      versions,
      templateSlots,
      overrides: [],
      logs: [],
      categories,
    });
    expect(sat.slots).toHaveLength(1);
    expect(sat.slots[0].title).toBe('Membaca Santai');
  });

  it('handles holiday overrides cleanly', () => {
    const overrides: DayOverride[] = [
      { ...baseFields, id: 'ov-1', date: '2026-03-05', kind: 'holiday', note: 'Libur keluarga', patch: null },
    ];
    const day = resolveDaySchedule({
      date: '2026-03-05',
      plans,
      versions,
      templateSlots,
      overrides,
      logs: [],
      categories,
    });
    expect(day.isHoliday).toBe(true);
    expect(day.holidayNote).toBe('Libur keluarga');
    expect(day.slots).toHaveLength(0);
  });

  it('applies single-day custom_slots patch without modifying template', () => {
    const overrides: DayOverride[] = [
      {
        ...baseFields,
        id: 'ov-2',
        date: '2026-03-05',
        kind: 'custom_slots',
        note: 'Geser belajar sore',
        patch: {
          removed_slot_ids: ['slot-2'],
          modified_slots: [
            {
              id: 'slot-1',
              start_time: '19:00',
              duration_minutes: 60,
              title: 'Bunpou Malam',
              category_id: 'cat-study',
              color: null,
              icon: null,
              plan_id: 'plan-n3',
            },
          ],
          added_slots: [
            {
              id: 'added-1',
              start_time: '20:30',
              duration_minutes: 30,
              title: 'Review Kosakata',
              category_id: 'cat-study',
              color: 'cyan',
              icon: 'book',
              plan_id: 'plan-n3',
            },
          ],
        },
      },
    ];

    const day = resolveDaySchedule({
      date: '2026-03-05',
      plans,
      versions,
      templateSlots,
      overrides,
      logs: [],
      categories,
    });
    expect(day.slots.map((s) => `${s.start_time} ${s.title}`)).toEqual([
      '19:00 Bunpou Malam',
      '20:30 Review Kosakata',
    ]);
  });

  it('preserves historical SlotLog snapshots even when template or plan changed later', () => {
    const logs: SlotLog[] = [
      {
        ...baseFields,
        id: 'log-1',
        date: '2026-03-05',
        plan_id: 'plan-n3',
        slot_id: 'old-slot-id',
        snapshot_title: 'Listening N3 旧',
        snapshot_start_time: '07:30',
        snapshot_duration_minutes: 45,
        snapshot_category_id: 'cat-study',
        snapshot_counts_toward_stats: true,
        status: 'done',
        notes: 'Semua soal lancar',
        actual_duration_minutes: 45,
      },
    ];

    const day = resolveDaySchedule({
      date: '2026-03-05',
      plans: [], // plan deleted/paused later
      versions,
      templateSlots,
      overrides: [],
      logs,
      categories,
    });

    expect(day.slots).toHaveLength(1);
    expect(day.slots[0].is_historical_snapshot).toBe(true);
    expect(day.slots[0].title).toBe('Listening N3 旧');
    expect(day.slots[0].log?.status).toBe('done');
  });

  it('detects overlapping slots and overlapping active plans', () => {
    const conflicts = detectSlotConflicts([
      { id: 'a', title: 'Slot A', start_time: '09:00', duration_minutes: 60 },
      { id: 'b', title: 'Slot B', start_time: '09:30', duration_minutes: 45 },
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].message).toContain('bentrok');

    const warnings = checkPlansOverlap(
      {
        id: 'plan-2',
        name: 'Rencana Kedua',
        start_date: '2026-03-01',
        end_date: '2026-03-20',
        default_template_id: 'tpl-weekday',
        weekday_template_ids: {},
        active: true,
      },
      plans,
      versions,
      templateSlots
    );
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('computes plan progress and next upcoming slot', () => {
    const prog = getPlanProgress(plans[0], '2026-03-23');
    expect(prog.totalDays).toBe(60);
    expect(prog.currentDay).toBe(23);
    expect(prog.label).toBe('Hari ke-23 dari 60');

    const day = resolveDaySchedule({
      date: '2026-03-05',
      plans,
      versions,
      templateSlots,
      overrides: [],
      logs: [],
      categories,
    });
    const ongoing = getNextUpcomingSlot(day.slots, 9 * 60 + 15);
    expect(ongoing?.kind).toBe('ongoing');
    expect(ongoing?.slot.title).toBe('Bunpou 文法');

    const upcoming = getNextUpcomingSlot(day.slots, 10 * 60 + 30);
    expect(upcoming?.kind).toBe('upcoming');
    expect(upcoming?.slot.title).toBe('Istirahat Siang');
  });
});
