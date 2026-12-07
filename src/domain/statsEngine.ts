import {
  addLocalDays,
  enumerateDateRange,
  formatIndonesianDayMonth,
  formatIndonesianShortDate,
  subLocalDays,
} from '@/domain/dateUtils';
import { resolveDaySchedule, type ResolvedDaySchedule } from '@/domain/scheduleEngine';
import type {
  AirdropItem,
  Category,
  DayOverride,
  SchedulePlan,
  SlotLog,
  TemplateSlot,
  TemplateVersion,
} from '@/types/models';

export type DayEvalState = 'holiday' | 'no_plan' | 'not_evaluated' | 'evaluated';

export interface DaySummary {
  date: string;
  state: DayEvalState;
  totalEligibleSlots: number;
  doneCount: number;
  partialCount: number;
  skippedCount: number;
  restCount: number;
  completionPercent: number | null; // null when holiday, no_plan, or not_evaluated
  feedbackMessage: string;
}

export interface StreakResult {
  currentStreak: number;
  longestStreak: number;
  threshold: number;
}

export interface SkippedSlotPattern {
  key: string;
  title: string;
  start_time: string;
  skippedCount: number;
  totalLoggedDays: number;
  insightText: string;
}

export interface CategoryBreakdownItem {
  category_id: string | null;
  category_name: string;
  color: string;
  counts_toward_stats: boolean;
  doneCount: number;
  partialCount: number;
  skippedCount: number;
  totalCount: number;
  completionPercent: number | null;
}

export interface WeeklyBarPoint {
  date: string;
  dayLabel: string;
  completionPercent: number;
  evaluated: boolean;
  state: DayEvalState;
}

export interface HeatmapCell {
  date: string;
  state: DayEvalState;
  completionPercent: number | null;
  label: string;
}

export function buildNeutralFeedback(
  state: DayEvalState,
  percent: number | null,
  doneCount: number,
  partialCount: number,
  totalEligible: number
): string {
  if (state === 'holiday') return 'Hari libur — tidak dihitung dalam statistik.';
  if (state === 'no_plan') return 'Tidak ada rencana jadwal aktif pada tanggal ini.';
  if (state === 'not_evaluated') return 'Evaluasi untuk tanggal ini belum diisi.';
  if (totalEligible === 0) return 'Evaluasi tersimpan (hanya slot istirahat).';
  if (percent === 100) {
    return `Seluruh ${totalEligible} slot terlaksana sesuai rencana.`;
  }
  if ((percent ?? 0) >= 70) {
    return `Evaluasi tersimpan — ${doneCount} selesai dan ${partialCount} sebagian dari ${totalEligible} slot.`;
  }
  if ((percent ?? 0) > 0) {
    return 'Evaluasi hari ini sudah tersimpan. Ada beberapa slot yang belum terlaksana.';
  }
  return 'Evaluasi tersimpan. Kamu bisa meninjau ulang jadwal jika pola ini berulang.';
}

export function computeDaySummary(
  resolved: ResolvedDaySchedule,
  dateLogs: SlotLog[]
): DaySummary {
  const activeLogs = dateLogs.filter(
    (l) => l.deleted_at === null && l.date === resolved.date
  );

  if (resolved.isHoliday) {
    return {
      date: resolved.date,
      state: 'holiday',
      totalEligibleSlots: 0,
      doneCount: 0,
      partialCount: 0,
      skippedCount: 0,
      restCount: 0,
      completionPercent: null,
      feedbackMessage: buildNeutralFeedback('holiday', null, 0, 0, 0),
    };
  }

  if (resolved.slots.length === 0 && activeLogs.length === 0) {
    return {
      date: resolved.date,
      state: 'no_plan',
      totalEligibleSlots: 0,
      doneCount: 0,
      partialCount: 0,
      skippedCount: 0,
      restCount: 0,
      completionPercent: null,
      feedbackMessage: buildNeutralFeedback('no_plan', null, 0, 0, 0),
    };
  }

  // Distinguish "not evaluated" from "evaluated with 0%"
  if (activeLogs.length === 0) {
    return {
      date: resolved.date,
      state: 'not_evaluated',
      totalEligibleSlots: resolved.slots.filter((s) => s.counts_toward_stats).length,
      doneCount: 0,
      partialCount: 0,
      skippedCount: 0,
      restCount: resolved.slots.filter((s) => !s.counts_toward_stats).length,
      completionPercent: null,
      feedbackMessage: buildNeutralFeedback('not_evaluated', null, 0, 0, 0),
    };
  }

  let doneCount = 0;
  let partialCount = 0;
  let skippedCount = 0;
  let restCount = 0;
  let eligibleCount = 0;
  let scoreSum = 0;

  for (const log of activeLogs) {
    if (!log.snapshot_counts_toward_stats) {
      restCount++;
      continue;
    }
    eligibleCount++;
    if (log.status === 'done') {
      doneCount++;
      scoreSum += 1;
    } else if (log.status === 'partial') {
      partialCount++;
      scoreSum += 0.5;
    } else {
      skippedCount++;
    }
  }

  const completionPercent =
    eligibleCount > 0 ? Math.round((scoreSum / eligibleCount) * 100) : 100;

  return {
    date: resolved.date,
    state: 'evaluated',
    totalEligibleSlots: eligibleCount,
    doneCount,
    partialCount,
    skippedCount,
    restCount,
    completionPercent,
    feedbackMessage: buildNeutralFeedback(
      'evaluated',
      completionPercent,
      doneCount,
      partialCount,
      eligibleCount
    ),
  };
}

export function computeStreak(
  todayStr: string,
  summariesByDate: Map<string, DaySummary>,
  threshold: number,
  lookbackDays = 365
): StreakResult {
  const startDate = subLocalDays(todayStr, lookbackDays);
  const allDates = enumerateDateRange(startDate, todayStr);

  // Compute longest streak chronologically
  let longestStreak = 0;
  let running = 0;

  for (const d of allDates) {
    const summary = summariesByDate.get(d);
    if (!summary || summary.state === 'holiday' || summary.state === 'no_plan') {
      continue;
    }
    if (
      summary.state === 'evaluated' &&
      summary.completionPercent !== null &&
      summary.completionPercent >= threshold
    ) {
      running++;
      if (running > longestStreak) longestStreak = running;
    } else if (d === todayStr && summary.state === 'not_evaluated') {
      // Today hasn't been evaluated yet; do not break streak prematurely
      continue;
    } else {
      running = 0;
    }
  }

  // Compute current streak walking backwards from todayStr
  let currentStreak = 0;
  for (let i = allDates.length - 1; i >= 0; i--) {
    const d = allDates[i];
    const summary = summariesByDate.get(d);
    if (!summary || summary.state === 'holiday' || summary.state === 'no_plan') {
      continue;
    }
    if (d === todayStr && summary.state === 'not_evaluated') {
      continue;
    }
    if (
      summary.state === 'evaluated' &&
      summary.completionPercent !== null &&
      summary.completionPercent >= threshold
    ) {
      currentStreak++;
    } else {
      break;
    }
  }

  return {
    currentStreak,
    longestStreak,
    threshold,
  };
}

export function computeMostSkippedSlots(logs: SlotLog[]): SkippedSlotPattern[] {
  const activeLogs = logs.filter(
    (l) => l.deleted_at === null && l.snapshot_counts_toward_stats
  );
  const groups = new Map<
    string,
    { title: string; start_time: string; skipped: number; total: number }
  >();

  for (const log of activeLogs) {
    const key = `${log.snapshot_start_time}__${log.snapshot_title.trim().toLowerCase()}`;
    const existing = groups.get(key) ?? {
      title: log.snapshot_title,
      start_time: log.snapshot_start_time,
      skipped: 0,
      total: 0,
    };
    existing.total++;
    if (log.status === 'skipped') {
      existing.skipped++;
    }
    groups.set(key, existing);
  }

  return Array.from(groups.entries())
    .filter(([, g]) => g.skipped > 0)
    .map(([key, g]) => ({
      key,
      title: g.title,
      start_time: g.start_time,
      skippedCount: g.skipped,
      totalLoggedDays: g.total,
      insightText: `Slot ${g.start_time} (${g.title}) dilewati ${g.skipped} dari ${g.total} hari.`,
    }))
    .sort((a, b) => {
      if (b.skippedCount !== a.skippedCount) return b.skippedCount - a.skippedCount;
      return b.skippedCount / b.totalLoggedDays - a.skippedCount / a.totalLoggedDays;
    });
}

export function computeCategoryBreakdown(
  logs: SlotLog[],
  categories: Category[]
): CategoryBreakdownItem[] {
  const catMap = new Map<string, Category>();
  for (const c of categories) {
    if (c.deleted_at === null) catMap.set(c.id, c);
  }

  const groups = new Map<string, CategoryBreakdownItem>();

  for (const log of logs) {
    if (log.deleted_at !== null) continue;
    const catId = log.snapshot_category_id;
    const key = catId ?? '__none__';
    const cat = catId ? catMap.get(catId) : undefined;
    const item = groups.get(key) ?? {
      category_id: catId,
      category_name: cat?.name ?? 'Tanpa kategori',
      color: cat?.color ?? 'slate',
      counts_toward_stats: log.snapshot_counts_toward_stats,
      doneCount: 0,
      partialCount: 0,
      skippedCount: 0,
      totalCount: 0,
      completionPercent: null,
    };

    item.totalCount++;
    if (log.status === 'done') item.doneCount++;
    else if (log.status === 'partial') item.partialCount++;
    else item.skippedCount++;

    groups.set(key, item);
  }

  return Array.from(groups.values())
    .map((item) => {
      if (!item.counts_toward_stats || item.totalCount === 0) {
        return { ...item, completionPercent: null };
      }
      const score = item.doneCount + item.partialCount * 0.5;
      return {
        ...item,
        completionPercent: Math.round((score / item.totalCount) * 100),
      };
    })
    .sort((a, b) => b.totalCount - a.totalCount);
}

export interface PeriodStatsInput {
  startDate: string;
  endDate: string;
  todayStr: string;
  streakThreshold: number;
  plans: SchedulePlan[];
  versions: TemplateVersion[];
  templateSlots: TemplateSlot[];
  overrides: DayOverride[];
  logs: SlotLog[];
  categories: Category[];
  airdrops?: AirdropItem[];
}

export interface PeriodStatsResult {
  overallPercent: number | null;
  evaluatedDaysCount: number;
  eligibleDaysCount: number;
  holidayCount: number;
  streak: StreakResult;
  daySummaries: DaySummary[];
  weeklyChart: WeeklyBarPoint[];
  heatmapCells: HeatmapCell[];
  mostSkipped: SkippedSlotPattern[];
  categoryBreakdown: CategoryBreakdownItem[];
}

export function computePeriodStats(input: PeriodStatsInput): PeriodStatsResult {
  const {
    startDate,
    endDate,
    todayStr,
    streakThreshold,
    plans,
    versions,
    templateSlots,
    overrides,
    logs,
    categories,
    airdrops = [],
  } = input;

  // Build summaries for streak lookback + requested range
  const streakStart = subLocalDays(todayStr, 180);
  const effectiveMinDate = streakStart < startDate ? streakStart : startDate;
  const effectiveMaxDate = todayStr > endDate ? todayStr : endDate;
  const allDates = enumerateDateRange(effectiveMinDate, effectiveMaxDate);

  const summaryMap = new Map<string, DaySummary>();

  for (const d of allDates) {
    const resolved = resolveDaySchedule({
      date: d,
      plans,
      versions,
      templateSlots,
      overrides,
      logs,
      categories,
      airdrops,
    });
    const summary = computeDaySummary(resolved, logs);
    summaryMap.set(d, summary);
  }

  const periodDates = enumerateDateRange(startDate, endDate);
  const periodSummaries = periodDates.map((d) => summaryMap.get(d)!);

  const periodLogs = logs.filter(
    (l) => l.deleted_at === null && l.date >= startDate && l.date <= endDate
  );

  let evaluatedDaysCount = 0;
  let eligibleDaysCount = 0;
  let holidayCount = 0;
  let percentSum = 0;

  for (const s of periodSummaries) {
    if (s.state === 'holiday') {
      holidayCount++;
      continue;
    }
    if (s.state === 'no_plan') continue;
    eligibleDaysCount++;
    if (s.state === 'evaluated' && s.completionPercent !== null) {
      evaluatedDaysCount++;
      percentSum += s.completionPercent;
    }
  }

  const overallPercent =
    evaluatedDaysCount > 0 ? Math.round(percentSum / evaluatedDaysCount) : null;

  const streak = computeStreak(todayStr, summaryMap, streakThreshold, 180);

  // Weekly chart: last 7 days within period (up to today or endDate)
  const chartEnd = endDate < todayStr ? endDate : todayStr;
  const chartStart = addLocalDays(chartEnd, -6);
  const chartDates = enumerateDateRange(chartStart, chartEnd);
  const weeklyChart: WeeklyBarPoint[] = chartDates.map((d) => {
    const s =
      summaryMap.get(d) ??
      computeDaySummary(
        resolveDaySchedule({
          date: d,
          plans,
          versions,
          templateSlots,
          overrides,
          logs,
          categories,
          airdrops,
        }),
        logs
      );
    return {
      date: d,
      dayLabel: formatIndonesianDayMonth(d),
      completionPercent: s.completionPercent ?? 0,
      evaluated: s.state === 'evaluated',
      state: s.state,
    };
  });

  const heatmapCells: HeatmapCell[] = periodSummaries.map((s) => {
    let statusText = 'Tanpa jadwal';
    if (s.state === 'holiday') statusText = 'Hari libur';
    else if (s.state === 'not_evaluated') statusText = 'Belum dievaluasi';
    else if (s.state === 'evaluated') statusText = `${s.completionPercent ?? 0}% selesai`;

    return {
      date: s.date,
      state: s.state,
      completionPercent: s.completionPercent,
      label: `${formatIndonesianShortDate(s.date)}: ${statusText}`,
    };
  });

  return {
    overallPercent,
    evaluatedDaysCount,
    eligibleDaysCount,
    holidayCount,
    streak,
    daySummaries: periodSummaries,
    weeklyChart,
    heatmapCells,
    mostSkipped: computeMostSkippedSlots(periodLogs),
    categoryBreakdown: computeCategoryBreakdown(periodLogs, categories),
  };
}

export function searchNoteHistory(
  logs: SlotLog[],
  query: string,
  slotTitleFilter: string
): SlotLog[] {
  const q = query.trim().toLowerCase();
  const titleFilter = slotTitleFilter.trim().toLowerCase();

  return logs
    .filter((l) => l.deleted_at === null && l.notes.trim().length > 0)
    .filter((l) => {
      if (titleFilter && l.snapshot_title.trim().toLowerCase() !== titleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        l.notes.toLowerCase().includes(q) ||
        l.snapshot_title.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.snapshot_start_time.localeCompare(a.snapshot_start_time);
    });
}
