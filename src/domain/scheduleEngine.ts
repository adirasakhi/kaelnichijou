import {
  diffDaysInclusive,
  formatSlotEndTime,
  getWeekdayKey,
  parseTimeToMinutes,
} from '@/domain/dateUtils';
import type {
  AirdropItem,
  Category,
  CategoryColorKey,
  CategoryIconKey,
  DayOverride,
  SchedulePlan,
  SlotLog,
  TemplateSlot,
  TemplateVersion,
} from '@/types/models';

export interface ResolvedSlot {
  slot_id: string;
  plan_id: string | null;
  template_id: string | null;
  airdrop_id: string | null;
  airdrop_url: string | null;
  airdrop_kind: string | null;
  is_airdrop_routine: boolean;
  title: string;
  start_time: string;
  duration_minutes: number;
  end_time: string;
  category_id: string | null;
  category_name: string | null;
  color: CategoryColorKey;
  icon: CategoryIconKey | null;
  counts_toward_stats: boolean;
  is_override_added: boolean;
  is_override_modified: boolean;
  is_historical_snapshot: boolean;
  log: SlotLog | null;
}

export interface SlotConflict {
  slotAId: string;
  slotATitle: string;
  slotAStart: string;
  slotBId: string;
  slotBTitle: string;
  slotBStart: string;
  message: string;
}

export interface ResolvedDaySchedule {
  date: string;
  isHoliday: boolean;
  holidayNote: string;
  hasCustomOverride: boolean;
  overrideNote: string;
  activePlans: SchedulePlan[];
  slots: ResolvedSlot[];
  conflicts: SlotConflict[];
}

export interface ScheduleEngineInput {
  date: string;
  plans: SchedulePlan[];
  versions: TemplateVersion[];
  templateSlots: TemplateSlot[];
  overrides: DayOverride[];
  logs: SlotLog[];
  categories: Category[];
  airdrops?: AirdropItem[];
}

export function getActiveVersionForDate(
  templateId: string,
  date: string,
  versions: TemplateVersion[]
): TemplateVersion | null {
  const candidates = versions
    .filter(
      (v) =>
        v.deleted_at === null &&
        v.template_id === templateId &&
        v.effective_from <= date
    )
    .sort((a, b) => {
      const cmp = b.effective_from.localeCompare(a.effective_from);
      if (cmp !== 0) return cmp;
      return b.created_at.localeCompare(a.created_at);
    });

  if (candidates.length > 0) return candidates[0];

  // Fallback: if all versions have effective_from in the future, do not retroactively apply them;
  // return null so past dates stay clean unless already logged.
  return null;
}

export function detectSlotConflicts(
  slots: Array<{ id?: string; slot_id?: string; title: string; start_time: string; duration_minutes: number }>
): SlotConflict[] {
  const sorted = [...slots].sort((a, b) =>
    a.start_time.localeCompare(b.start_time)
  );
  const conflicts: SlotConflict[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    const aStart = parseTimeToMinutes(a.start_time);
    const aEnd = aStart + a.duration_minutes;

    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      const bStart = parseTimeToMinutes(b.start_time);
      if (bStart < aEnd) {
        const aEndStr = formatSlotEndTime(a.start_time, a.duration_minutes);
        conflicts.push({
          slotAId: a.slot_id ?? a.id ?? String(i),
          slotATitle: a.title,
          slotAStart: a.start_time,
          slotBId: b.slot_id ?? b.id ?? String(j),
          slotBTitle: b.title,
          slotBStart: b.start_time,
          message: `Slot "${a.title}" (${a.start_time}–${aEndStr}) bentrok dengan "${b.title}" (${b.start_time}).`,
        });
      } else {
        break;
      }
    }
  }

  return conflicts;
}

export function resolveDaySchedule(input: ScheduleEngineInput): ResolvedDaySchedule {
  const { date, plans, versions, templateSlots, overrides, logs, categories, airdrops = [] } = input;

  const categoryMap = new Map<string, Category>();
  for (const cat of categories) {
    if (cat.deleted_at === null) {
      categoryMap.set(cat.id, cat);
    }
  }

  const airdropMap = new Map<string, AirdropItem>();
  for (const ad of airdrops) {
    if (ad.deleted_at === null) {
      airdropMap.set(ad.id, ad);
    }
  }

  const dayOverride = overrides.find(
    (o) => o.deleted_at === null && o.date === date
  );

  const dayLogs = logs.filter((l) => l.deleted_at === null && l.date === date);
  const logBySlotId = new Map<string, SlotLog>();
  for (const log of dayLogs) {
    logBySlotId.set(log.slot_id, log);
  }

  const activePlans = plans.filter(
    (p) =>
      p.deleted_at === null &&
      p.active &&
      p.start_date <= date &&
      p.end_date >= date
  );

  if (dayOverride?.kind === 'holiday') {
    return {
      date,
      isHoliday: true,
      holidayNote: dayOverride.note || 'Hari libur',
      hasCustomOverride: false,
      overrideNote: '',
      activePlans,
      slots: [],
      conflicts: [],
    };
  }

  const weekdayKey = getWeekdayKey(date);
  const resolvedMap = new Map<string, ResolvedSlot>();

  for (const plan of activePlans) {
    const templateId =
      plan.weekday_template_ids?.[weekdayKey] || plan.default_template_id;
    const version = getActiveVersionForDate(templateId, date, versions);
    if (!version) continue;

    const versionSlots = templateSlots.filter(
      (s) => s.deleted_at === null && s.version_id === version.id
    );

    for (const slot of versionSlots) {
      const cat = slot.category_id ? categoryMap.get(slot.category_id) ?? null : null;
      const log = logBySlotId.get(slot.id) ?? null;
      const linkedAirdropId = log?.airdrop_id ?? slot.airdrop_id ?? null;
      const linkedAirdrop = linkedAirdropId ? airdropMap.get(linkedAirdropId) ?? null : null;

      const title = log ? log.snapshot_title : slot.title;
      const startTime = log ? log.snapshot_start_time : slot.start_time;
      const duration = log ? log.snapshot_duration_minutes : slot.duration_minutes;
      const countsTowardStats = log
        ? log.snapshot_counts_toward_stats
        : cat
        ? cat.counts_toward_stats
        : true;

      resolvedMap.set(slot.id, {
        slot_id: slot.id,
        plan_id: plan.id,
        template_id: templateId,
        airdrop_id: linkedAirdropId,
        airdrop_url: linkedAirdrop?.url ?? null,
        airdrop_kind: linkedAirdrop?.kind ?? null,
        is_airdrop_routine: false,
        title,
        start_time: startTime,
        duration_minutes: duration,
        end_time: formatSlotEndTime(startTime, duration),
        category_id: log ? log.snapshot_category_id : slot.category_id,
        category_name: cat?.name ?? null,
        color: slot.color ?? cat?.color ?? 'violet',
        icon: slot.icon ?? cat?.icon ?? null,
        counts_toward_stats: countsTowardStats,
        is_override_added: false,
        is_override_modified: false,
        is_historical_snapshot: Boolean(log),
        log,
      });
    }
  }

  // Add direct routine Airdrop schedules (active & matching weekday)
  for (const ad of airdrops) {
    if (ad.deleted_at !== null || !ad.schedule_enabled || !ad.schedule_time) continue;
    if (ad.status === 'done') continue;
    if (ad.schedule_weekdays.length > 0 && !ad.schedule_weekdays.includes(weekdayKey)) {
      continue;
    }

    const slotId = `airdrop-routine:${ad.id}`;
    const log = logBySlotId.get(slotId) ?? null;
    const cat = ad.schedule_category_id
      ? categoryMap.get(ad.schedule_category_id) ?? null
      : null;

    const title = log ? log.snapshot_title : `Airdrop: ${ad.name}`;
    const startTime = log ? log.snapshot_start_time : ad.schedule_time;
    const duration = log
      ? log.snapshot_duration_minutes
      : Math.max(5, ad.schedule_duration_minutes || 15);
    const countsTowardStats = log
      ? log.snapshot_counts_toward_stats
      : cat
      ? cat.counts_toward_stats
      : true;

    resolvedMap.set(slotId, {
      slot_id: slotId,
      plan_id: null,
      template_id: null,
      airdrop_id: ad.id,
      airdrop_url: ad.url,
      airdrop_kind: ad.kind,
      is_airdrop_routine: true,
      title,
      start_time: startTime,
      duration_minutes: duration,
      end_time: formatSlotEndTime(startTime, duration),
      category_id: log ? log.snapshot_category_id : ad.schedule_category_id,
      category_name: cat?.name ?? null,
      color: cat?.color ?? 'cyan',
      icon: cat?.icon ?? 'sparkles',
      counts_toward_stats: countsTowardStats,
      is_override_added: false,
      is_override_modified: false,
      is_historical_snapshot: Boolean(log),
      log,
    });
  }

  // Apply single-day custom slot override
  if (dayOverride?.kind === 'custom_slots' && dayOverride.patch) {
    const patch = dayOverride.patch;
    for (const removedId of patch.removed_slot_ids) {
      // Never hide a slot that already has a recorded SlotLog snapshot
      if (!logBySlotId.has(removedId)) {
        resolvedMap.delete(removedId);
      }
    }

    for (const mod of patch.modified_slots) {
      const existing = resolvedMap.get(mod.id);
      const log = logBySlotId.get(mod.id) ?? null;
      const cat = mod.category_id ? categoryMap.get(mod.category_id) ?? null : null;
      const linkedAirdropId = log?.airdrop_id ?? mod.airdrop_id ?? existing?.airdrop_id ?? null;
      const linkedAirdrop = linkedAirdropId ? airdropMap.get(linkedAirdropId) ?? null : null;
      const startTime = log ? log.snapshot_start_time : mod.start_time;
      const duration = log ? log.snapshot_duration_minutes : mod.duration_minutes;
      resolvedMap.set(mod.id, {
        slot_id: mod.id,
        plan_id: existing?.plan_id ?? mod.plan_id,
        template_id: existing?.template_id ?? null,
        airdrop_id: linkedAirdropId,
        airdrop_url: linkedAirdrop?.url ?? existing?.airdrop_url ?? null,
        airdrop_kind: linkedAirdrop?.kind ?? existing?.airdrop_kind ?? null,
        is_airdrop_routine: existing?.is_airdrop_routine ?? false,
        title: log ? log.snapshot_title : mod.title,
        start_time: startTime,
        duration_minutes: duration,
        end_time: formatSlotEndTime(startTime, duration),
        category_id: log ? log.snapshot_category_id : mod.category_id,
        category_name: cat?.name ?? null,
        color: mod.color ?? cat?.color ?? 'violet',
        icon: mod.icon ?? cat?.icon ?? null,
        counts_toward_stats: log
          ? log.snapshot_counts_toward_stats
          : cat
          ? cat.counts_toward_stats
          : true,
        is_override_added: false,
        is_override_modified: true,
        is_historical_snapshot: Boolean(log),
        log,
      });
    }

    for (const added of patch.added_slots) {
      const log = logBySlotId.get(added.id) ?? null;
      const cat = added.category_id ? categoryMap.get(added.category_id) ?? null : null;
      const linkedAirdropId = log?.airdrop_id ?? added.airdrop_id ?? null;
      const linkedAirdrop = linkedAirdropId ? airdropMap.get(linkedAirdropId) ?? null : null;
      const startTime = log ? log.snapshot_start_time : added.start_time;
      const duration = log ? log.snapshot_duration_minutes : added.duration_minutes;
      resolvedMap.set(added.id, {
        slot_id: added.id,
        plan_id: added.plan_id,
        template_id: null,
        airdrop_id: linkedAirdropId,
        airdrop_url: linkedAirdrop?.url ?? null,
        airdrop_kind: linkedAirdrop?.kind ?? null,
        is_airdrop_routine: false,
        title: log ? log.snapshot_title : added.title,
        start_time: startTime,
        duration_minutes: duration,
        end_time: formatSlotEndTime(startTime, duration),
        category_id: log ? log.snapshot_category_id : added.category_id,
        category_name: cat?.name ?? null,
        color: added.color ?? cat?.color ?? 'cyan',
        icon: added.icon ?? cat?.icon ?? null,
        counts_toward_stats: log
          ? log.snapshot_counts_toward_stats
          : cat
          ? cat.counts_toward_stats
          : true,
        is_override_added: true,
        is_override_modified: false,
        is_historical_snapshot: Boolean(log),
        log,
      });
    }
  }

  // Include any historical SlotLogs whose template/plan was later deleted or paused,
  // so past evaluation snapshots remain completely intact.
  for (const log of dayLogs) {
    if (!resolvedMap.has(log.slot_id)) {
      const cat = log.snapshot_category_id
        ? categoryMap.get(log.snapshot_category_id) ?? null
        : null;
      const linkedAirdropId = log.airdrop_id ?? null;
      const linkedAirdrop = linkedAirdropId ? airdropMap.get(linkedAirdropId) ?? null : null;
      resolvedMap.set(log.slot_id, {
        slot_id: log.slot_id,
        plan_id: log.plan_id,
        template_id: null,
        airdrop_id: linkedAirdropId,
        airdrop_url: linkedAirdrop?.url ?? null,
        airdrop_kind: linkedAirdrop?.kind ?? null,
        is_airdrop_routine: log.slot_id.startsWith('airdrop-routine:'),
        title: log.snapshot_title,
        start_time: log.snapshot_start_time,
        duration_minutes: log.snapshot_duration_minutes,
        end_time: formatSlotEndTime(log.snapshot_start_time, log.snapshot_duration_minutes),
        category_id: log.snapshot_category_id,
        category_name: cat?.name ?? null,
        color: cat?.color ?? 'violet',
        icon: cat?.icon ?? null,
        counts_toward_stats: log.snapshot_counts_toward_stats,
        is_override_added: false,
        is_override_modified: false,
        is_historical_snapshot: true,
        log,
      });
    }
  }

  const slots = Array.from(resolvedMap.values()).sort((a, b) =>
    a.start_time.localeCompare(b.start_time)
  );

  const conflicts = detectSlotConflicts(slots);

  return {
    date,
    isHoliday: false,
    holidayNote: '',
    hasCustomOverride: dayOverride?.kind === 'custom_slots',
    overrideNote: dayOverride?.note ?? '',
    activePlans,
    slots,
    conflicts,
  };
}

export function checkPlansOverlap(
  candidate: Pick<SchedulePlan, 'id' | 'name' | 'start_date' | 'end_date' | 'default_template_id' | 'weekday_template_ids' | 'active'>,
  existingPlans: SchedulePlan[],
  versions: TemplateVersion[],
  templateSlots: TemplateSlot[]
): string[] {
  if (!candidate.active) return [];
  const warnings: string[] = [];

  for (const other of existingPlans) {
    if (other.deleted_at !== null || !other.active || other.id === candidate.id) continue;
    const overlapStart = candidate.start_date > other.start_date ? candidate.start_date : other.start_date;
    const overlapEnd = candidate.end_date < other.end_date ? candidate.end_date : other.end_date;
    if (overlapStart > overlapEnd) continue;

    // Sample up to 7 weekdays within overlapping range
    const candVersion = getActiveVersionForDate(candidate.default_template_id, overlapStart, versions);
    const otherVersion = getActiveVersionForDate(other.default_template_id, overlapStart, versions);
    if (!candVersion || !otherVersion) continue;

    const candSlots = templateSlots.filter(
      (s) => s.deleted_at === null && s.version_id === candVersion.id
    );
    const otherSlots = templateSlots.filter(
      (s) => s.deleted_at === null && s.version_id === otherVersion.id
    );
    const conflicts = detectSlotConflicts([...candSlots, ...otherSlots]);
    if (conflicts.length > 0) {
      warnings.push(
        `Bentrok waktu dengan rencana "${other.name}" (${conflicts[0].slotAStart} / ${conflicts[0].slotBStart}).`
      );
    }
  }

  return warnings;
}

export interface PlanProgress {
  totalDays: number;
  currentDay: number;
  status: 'upcoming' | 'active' | 'finished';
  label: string;
  percent: number;
}

export function getPlanProgress(plan: SchedulePlan, todayStr: string): PlanProgress {
  const totalDays = Math.max(1, diffDaysInclusive(plan.start_date, plan.end_date));
  if (todayStr < plan.start_date) {
    const daysUntil = diffDaysInclusive(todayStr, plan.start_date) - 1;
    return {
      totalDays,
      currentDay: 0,
      status: 'upcoming',
      label: `Mulai ${daysUntil} hari lagi (${totalDays} hari)`,
      percent: 0,
    };
  }
  if (todayStr > plan.end_date) {
    return {
      totalDays,
      currentDay: totalDays,
      status: 'finished',
      label: `Selesai (${totalDays} dari ${totalDays} hari)`,
      percent: 100,
    };
  }
  const currentDay = diffDaysInclusive(plan.start_date, todayStr);
  return {
    totalDays,
    currentDay,
    status: 'active',
    label: `Hari ke-${currentDay} dari ${totalDays}`,
    percent: Math.round((currentDay / totalDays) * 100),
  };
}

export interface NextSlotInfo {
  kind: 'ongoing' | 'upcoming';
  slot: ResolvedSlot;
  minutesUntilOrRemaining: number;
}

export function getNextUpcomingSlot(
  slots: ResolvedSlot[],
  nowMinutes: number
): NextSlotInfo | null {
  for (const slot of slots) {
    const start = parseTimeToMinutes(slot.start_time);
    const end = start + slot.duration_minutes;
    if (nowMinutes >= start && nowMinutes < end) {
      return {
        kind: 'ongoing',
        slot,
        minutesUntilOrRemaining: end - nowMinutes,
      };
    }
  }

  for (const slot of slots) {
    const start = parseTimeToMinutes(slot.start_time);
    if (start > nowMinutes) {
      return {
        kind: 'upcoming',
        slot,
        minutesUntilOrRemaining: start - nowMinutes,
      };
    }
  }

  return null;
}
