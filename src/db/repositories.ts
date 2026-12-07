import { db, DEFAULT_SETTING_ID, ensureInitialData, type KaelNichijouDB } from '@/db/database';
import type {
  AirdropItem,
  AirdropStatus,
  BaseEntity,
  Category,
  CategoryColorKey,
  CategoryIconKey,
  DayOverride,
  DayOverrideKind,
  DayOverridePatch,
  DayTemplate,
  EvaluationDraftEntry,
  LocalMeta,
  Priority,
  SchedulePlan,
  SlotEvalStatus,
  SlotLog,
  Task,
  TemplateSlot,
  TemplateVersion,
  UserSetting,
  WeekdayKey,
} from '@/types/models';

export interface SaveEvaluationEntryInput {
  slot_id: string;
  plan_id: string | null;
  airdrop_id?: string | null;
  snapshot_title: string;
  snapshot_start_time: string;
  snapshot_duration_minutes: number;
  snapshot_category_id: string | null;
  snapshot_counts_toward_stats: boolean;
  status: SlotEvalStatus;
  notes: string;
  actual_duration_minutes: number | null;
}

export interface SlotDraftInput {
  id?: string;
  start_time: string;
  duration_minutes: number;
  title: string;
  category_id: string | null;
  color: CategoryColorKey | null;
  icon: CategoryIconKey | null;
  sort_order?: number;
  airdrop_id?: string | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

async function getDeviceIdAndMarkDirty(targetDb: KaelNichijouDB): Promise<string> {
  const meta = await ensureInitialData(targetDb);
  if (meta.sync_enabled && !meta.has_pending_changes) {
    await targetDb.localMeta.update('singleton', { has_pending_changes: true });
  }
  return meta.device_id;
}

function makeBase(deviceId: string, now: string, id?: string): BaseEntity {
  return {
    id: id ?? crypto.randomUUID(),
    created_at: now,
    updated_at: now,
    deleted_at: null,
    device_id: deviceId,
  };
}

// ============================================================================
// Tasks
// ============================================================================

export interface CreateTaskInput {
  title: string;
  notes?: string;
  due_date?: string | null;
  priority?: Priority;
  category_id?: string | null;
}

export async function createTask(
  input: CreateTaskInput,
  targetDb: KaelNichijouDB = db
): Promise<Task> {
  return targetDb.transaction('rw', [targetDb.tasks, targetDb.localMeta, targetDb.settings, targetDb.categories], async () => {
    const deviceId = await getDeviceIdAndMarkDirty(targetDb);
    const now = nowIso();
    const task: Task = {
      ...makeBase(deviceId, now),
      title: input.title.trim(),
      notes: (input.notes ?? '').trim(),
      due_date: input.due_date ?? null,
      priority: input.priority ?? 'medium',
      completed: false,
      completed_at: null,
      category_id: input.category_id ?? null,
    };
    await targetDb.tasks.put(task);
    return task;
  });
}

export async function updateTask(
  id: string,
  patch: Partial<Pick<Task, 'title' | 'notes' | 'due_date' | 'priority' | 'category_id' | 'completed' | 'completed_at'>>,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.transaction('rw', [targetDb.tasks, targetDb.localMeta, targetDb.settings, targetDb.categories], async () => {
    const existing = await targetDb.tasks.get(id);
    if (!existing) return;
    const deviceId = await getDeviceIdAndMarkDirty(targetDb);
    await targetDb.tasks.put({
      ...existing,
      ...patch,
      updated_at: nowIso(),
      device_id: deviceId,
    });
  });
}

export async function toggleTaskComplete(
  id: string,
  completed: boolean,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  const now = nowIso();
  await updateTask(
    id,
    {
      completed,
      completed_at: completed ? now : null,
    },
    targetDb
  );
}

export async function softDeleteTask(id: string, targetDb: KaelNichijouDB = db): Promise<void> {
  await targetDb.transaction('rw', [targetDb.tasks, targetDb.localMeta, targetDb.settings, targetDb.categories], async () => {
    const existing = await targetDb.tasks.get(id);
    if (!existing) return;
    const deviceId = await getDeviceIdAndMarkDirty(targetDb);
    const now = nowIso();
    await targetDb.tasks.put({
      ...existing,
      deleted_at: now,
      updated_at: now,
      device_id: deviceId,
    });
  });
}

export async function restoreTask(id: string, targetDb: KaelNichijouDB = db): Promise<void> {
  await targetDb.transaction('rw', [targetDb.tasks, targetDb.localMeta, targetDb.settings, targetDb.categories], async () => {
    const existing = await targetDb.tasks.get(id);
    if (!existing) return;
    const deviceId = await getDeviceIdAndMarkDirty(targetDb);
    await targetDb.tasks.put({
      ...existing,
      deleted_at: null,
      updated_at: nowIso(),
      device_id: deviceId,
    });
  });
}

// ============================================================================
// Categories
// ============================================================================

export async function saveCategory(
  input: {
    id?: string;
    name: string;
    color: CategoryColorKey;
    icon: CategoryIconKey;
    counts_toward_stats: boolean;
  },
  targetDb: KaelNichijouDB = db
): Promise<Category> {
  return targetDb.transaction('rw', [targetDb.categories, targetDb.localMeta, targetDb.settings], async () => {
    const deviceId = await getDeviceIdAndMarkDirty(targetDb);
    const now = nowIso();
    if (input.id) {
      const existing = await targetDb.categories.get(input.id);
      if (existing) {
        const updated: Category = {
          ...existing,
          name: input.name.trim(),
          color: input.color,
          icon: input.icon,
          counts_toward_stats: input.counts_toward_stats,
          updated_at: now,
          device_id: deviceId,
        };
        await targetDb.categories.put(updated);
        return updated;
      }
    }
    const created: Category = {
      ...makeBase(deviceId, now, input.id),
      name: input.name.trim(),
      color: input.color,
      icon: input.icon,
      counts_toward_stats: input.counts_toward_stats,
    };
    await targetDb.categories.put(created);
    return created;
  });
}

export async function softDeleteCategory(id: string, targetDb: KaelNichijouDB = db): Promise<void> {
  await targetDb.transaction('rw', [targetDb.categories, targetDb.localMeta, targetDb.settings], async () => {
    const existing = await targetDb.categories.get(id);
    if (!existing) return;
    const deviceId = await getDeviceIdAndMarkDirty(targetDb);
    const now = nowIso();
    await targetDb.categories.put({
      ...existing,
      deleted_at: now,
      updated_at: now,
      device_id: deviceId,
    });
  });
}

// ============================================================================
// Templates & Versioned Slots
// ============================================================================

export async function saveTemplateWithVersion(
  input: {
    templateId?: string;
    name: string;
    effectiveFrom: string; // YYYY-MM-DD
    slots: SlotDraftInput[];
  },
  targetDb: KaelNichijouDB = db
): Promise<{ template: DayTemplate; version: TemplateVersion; slots: TemplateSlot[] }> {
  return targetDb.transaction(
    'rw',
    [
      targetDb.dayTemplates,
      targetDb.templateVersions,
      targetDb.templateSlots,
      targetDb.localMeta,
      targetDb.settings,
      targetDb.categories,
    ],
    async () => {
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();

      let template: DayTemplate;
      if (input.templateId) {
        const existing = await targetDb.dayTemplates.get(input.templateId);
        if (existing) {
          template = {
            ...existing,
            name: input.name.trim(),
            deleted_at: null,
            updated_at: now,
            device_id: deviceId,
          };
        } else {
          template = {
            ...makeBase(deviceId, now, input.templateId),
            name: input.name.trim(),
          };
        }
      } else {
        template = {
          ...makeBase(deviceId, now),
          name: input.name.trim(),
        };
      }
      await targetDb.dayTemplates.put(template);

      // Check if a version already exists for this exact effectiveFrom date
      const existingVersions = await targetDb.templateVersions
        .where('template_id')
        .equals(template.id)
        .filter((v) => v.deleted_at === null && v.effective_from === input.effectiveFrom)
        .toArray();

      let version: TemplateVersion;
      if (existingVersions.length > 0) {
        version = {
          ...existingVersions[0],
          updated_at: now,
          device_id: deviceId,
        };
        await targetDb.templateVersions.put(version);

        // Soft-delete previous slots belonging to this exact version before inserting updated ones
        const oldSlots = await targetDb.templateSlots
          .where('version_id')
          .equals(version.id)
          .filter((s) => s.deleted_at === null)
          .toArray();

        if (oldSlots.length > 0) {
          await targetDb.templateSlots.bulkPut(
            oldSlots.map((s) => ({
              ...s,
              deleted_at: now,
              updated_at: now,
              device_id: deviceId,
            }))
          );
        }
      } else {
        version = {
          ...makeBase(deviceId, now),
          template_id: template.id,
          effective_from: input.effectiveFrom,
        };
        await targetDb.templateVersions.put(version);
      }

      const sortedInputs = [...input.slots].sort((a, b) =>
        a.start_time.localeCompare(b.start_time)
      );

      const newSlots: TemplateSlot[] = sortedInputs.map((slot, index) => ({
        ...makeBase(deviceId, now),
        template_id: template.id,
        version_id: version.id,
        start_time: slot.start_time,
        duration_minutes: Math.max(5, Math.round(slot.duration_minutes)),
        title: slot.title.trim(),
        category_id: slot.category_id,
        color: slot.color,
        icon: slot.icon,
        sort_order: slot.sort_order ?? index,
        airdrop_id: slot.airdrop_id ?? null,
      }));

      if (newSlots.length > 0) {
        await targetDb.templateSlots.bulkPut(newSlots);
      }

      return { template, version, slots: newSlots };
    }
  );
}

export async function softDeleteTemplate(
  templateId: string,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [
      targetDb.dayTemplates,
      targetDb.templateVersions,
      targetDb.templateSlots,
      targetDb.localMeta,
      targetDb.settings,
      targetDb.categories,
    ],
    async () => {
      const existing = await targetDb.dayTemplates.get(templateId);
      if (!existing) return;
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();
      await targetDb.dayTemplates.put({
        ...existing,
        deleted_at: now,
        updated_at: now,
        device_id: deviceId,
      });

      const versions = await targetDb.templateVersions
        .where('template_id')
        .equals(templateId)
        .filter((v) => v.deleted_at === null)
        .toArray();
      if (versions.length > 0) {
        await targetDb.templateVersions.bulkPut(
          versions.map((v) => ({ ...v, deleted_at: now, updated_at: now, device_id: deviceId }))
        );
      }

      const slots = await targetDb.templateSlots
        .where('template_id')
        .equals(templateId)
        .filter((s) => s.deleted_at === null)
        .toArray();
      if (slots.length > 0) {
        await targetDb.templateSlots.bulkPut(
          slots.map((s) => ({ ...s, deleted_at: now, updated_at: now, device_id: deviceId }))
        );
      }
    }
  );
}

// ============================================================================
// Schedule Plans
// ============================================================================

export interface SavePlanInput {
  id?: string;
  name: string;
  start_date: string;
  end_date: string;
  default_template_id: string;
  weekday_template_ids?: Partial<Record<WeekdayKey, string>>;
  active?: boolean;
}

export async function saveSchedulePlan(
  input: SavePlanInput,
  targetDb: KaelNichijouDB = db
): Promise<SchedulePlan> {
  return targetDb.transaction(
    'rw',
    [targetDb.schedulePlans, targetDb.localMeta, targetDb.settings, targetDb.categories],
    async () => {
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();
      if (input.id) {
        const existing = await targetDb.schedulePlans.get(input.id);
        if (existing) {
          const updated: SchedulePlan = {
            ...existing,
            name: input.name.trim(),
            start_date: input.start_date,
            end_date: input.end_date,
            default_template_id: input.default_template_id,
            weekday_template_ids: input.weekday_template_ids ?? {},
            active: input.active ?? existing.active,
            updated_at: now,
            device_id: deviceId,
          };
          await targetDb.schedulePlans.put(updated);
          return updated;
        }
      }
      const created: SchedulePlan = {
        ...makeBase(deviceId, now, input.id),
        name: input.name.trim(),
        start_date: input.start_date,
        end_date: input.end_date,
        default_template_id: input.default_template_id,
        weekday_template_ids: input.weekday_template_ids ?? {},
        active: input.active ?? true,
      };
      await targetDb.schedulePlans.put(created);
      return created;
    }
  );
}

export async function toggleSchedulePlanActive(
  id: string,
  active: boolean,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.schedulePlans, targetDb.localMeta, targetDb.settings, targetDb.categories],
    async () => {
      const existing = await targetDb.schedulePlans.get(id);
      if (!existing) return;
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      await targetDb.schedulePlans.put({
        ...existing,
        active,
        updated_at: nowIso(),
        device_id: deviceId,
      });
    }
  );
}

export async function softDeleteSchedulePlan(
  id: string,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.schedulePlans, targetDb.localMeta, targetDb.settings, targetDb.categories],
    async () => {
      const existing = await targetDb.schedulePlans.get(id);
      if (!existing) return;
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();
      await targetDb.schedulePlans.put({
        ...existing,
        deleted_at: now,
        updated_at: now,
        device_id: deviceId,
      });
    }
  );
}

// ============================================================================
// Day Overrides (Holidays & Single-Day Customizations)
// ============================================================================

export async function saveDayOverride(
  input: {
    date: string;
    kind: DayOverrideKind;
    note: string;
    patch: DayOverridePatch | null;
  },
  targetDb: KaelNichijouDB = db
): Promise<DayOverride> {
  return targetDb.transaction(
    'rw',
    [targetDb.dayOverrides, targetDb.localMeta, targetDb.settings, targetDb.categories],
    async () => {
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();
      const existing = await targetDb.dayOverrides
        .where('date')
        .equals(input.date)
        .filter((o) => o.deleted_at === null)
        .first();

      if (existing) {
        const updated: DayOverride = {
          ...existing,
          kind: input.kind,
          note: input.note.trim(),
          patch: input.patch,
          updated_at: now,
          device_id: deviceId,
        };
        await targetDb.dayOverrides.put(updated);
        return updated;
      }

      const created: DayOverride = {
        ...makeBase(deviceId, now),
        date: input.date,
        kind: input.kind,
        note: input.note.trim(),
        patch: input.patch,
      };
      await targetDb.dayOverrides.put(created);
      return created;
    }
  );
}

export async function clearDayOverride(
  date: string,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.dayOverrides, targetDb.localMeta, targetDb.settings, targetDb.categories],
    async () => {
      const existing = await targetDb.dayOverrides
        .where('date')
        .equals(date)
        .filter((o) => o.deleted_at === null)
        .toArray();
      if (existing.length === 0) return;
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();
      await targetDb.dayOverrides.bulkPut(
        existing.map((o) => ({
          ...o,
          deleted_at: now,
          updated_at: now,
          device_id: deviceId,
        }))
      );
    }
  );
}

// ============================================================================
// Evaluations & Drafts
// ============================================================================

export async function saveEvalDraft(
  date: string,
  entries: Record<string, EvaluationDraftEntry>,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.evalDrafts.put({
    date,
    updated_at: nowIso(),
    entries,
  });
}

export async function clearEvalDraft(
  date: string,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.evalDrafts.delete(date);
}

export async function saveDayEvaluation(
  date: string,
  entries: SaveEvaluationEntryInput[],
  targetDb: KaelNichijouDB = db
): Promise<{ isFirstEvaluationEver: boolean }> {
  return targetDb.transaction(
    'rw',
    [
      targetDb.slotLogs,
      targetDb.evalDrafts,
      targetDb.localMeta,
      targetDb.settings,
      targetDb.categories,
    ],
    async () => {
      const metaBefore = await ensureInitialData(targetDb);
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();

      const existingLogs = await targetDb.slotLogs
        .where('date')
        .equals(date)
        .filter((l) => l.deleted_at === null)
        .toArray();

      const bySlotId = new Map<string, SlotLog>();
      for (const l of existingLogs) {
        bySlotId.set(l.slot_id, l);
      }

      const toPut: SlotLog[] = entries.map((entry) => {
        const existing = bySlotId.get(entry.slot_id);
        if (existing) {
          return {
            ...existing,
            airdrop_id: existing.airdrop_id ?? entry.airdrop_id ?? null,
            // Preserve historical snapshot once recorded; only fill if empty
            snapshot_title: existing.snapshot_title || entry.snapshot_title,
            snapshot_start_time: existing.snapshot_start_time || entry.snapshot_start_time,
            snapshot_duration_minutes:
              existing.snapshot_duration_minutes || entry.snapshot_duration_minutes,
            snapshot_category_id:
              existing.snapshot_category_id ?? entry.snapshot_category_id,
            snapshot_counts_toward_stats: existing.snapshot_counts_toward_stats,
            status: entry.status,
            notes: entry.notes.trim(),
            actual_duration_minutes: entry.actual_duration_minutes,
            updated_at: now,
            device_id: deviceId,
          };
        }
        return {
          ...makeBase(deviceId, now),
          date,
          plan_id: entry.plan_id,
          slot_id: entry.slot_id,
          airdrop_id: entry.airdrop_id ?? null,
          snapshot_title: entry.snapshot_title,
          snapshot_start_time: entry.snapshot_start_time,
          snapshot_duration_minutes: entry.snapshot_duration_minutes,
          snapshot_category_id: entry.snapshot_category_id,
          snapshot_counts_toward_stats: entry.snapshot_counts_toward_stats,
          status: entry.status,
          notes: entry.notes.trim(),
          actual_duration_minutes: entry.actual_duration_minutes,
        };
      });

      if (toPut.length > 0) {
        await targetDb.slotLogs.bulkPut(toPut);
      }

      await targetDb.evalDrafts.delete(date);

      const isFirstEvaluationEver = !metaBefore.first_evaluation_saved;
      if (isFirstEvaluationEver) {
        await targetDb.localMeta.update('singleton', { first_evaluation_saved: true });
      }

      return { isFirstEvaluationEver };
    }
  );
}

// ============================================================================
// Settings & Local Meta
// ============================================================================

export async function getActiveSettings(targetDb: KaelNichijouDB = db): Promise<UserSetting> {
  await ensureInitialData(targetDb);
  const byDefault = await targetDb.settings.get(DEFAULT_SETTING_ID);
  if (byDefault && byDefault.deleted_at === null) return byDefault;
  const first = await targetDb.settings.filter((s) => s.deleted_at === null).first();
  if (first) return first;
  const now = nowIso();
  const meta = await targetDb.localMeta.get('singleton');
  const fallback: UserSetting = {
    id: DEFAULT_SETTING_ID,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    device_id: meta?.device_id ?? crypto.randomUUID(),
    reminder_enabled: false,
    reminder_time: '21:00',
    slot_reminder_enabled: false,
    slot_reminder_minutes_before: 5,
    streak_threshold: 70,
    theme: 'dark',
    timezone: 'Asia/Jakarta',
  };
  await targetDb.settings.put(fallback);
  return fallback;
}

export async function updateSettings(
  patch: Partial<
    Pick<
      UserSetting,
      | 'reminder_enabled'
      | 'reminder_time'
      | 'slot_reminder_enabled'
      | 'slot_reminder_minutes_before'
      | 'streak_threshold'
      | 'theme'
      | 'timezone'
    >
  >,
  targetDb: KaelNichijouDB = db
): Promise<UserSetting> {
  return targetDb.transaction(
    'rw',
    [targetDb.settings, targetDb.localMeta, targetDb.categories],
    async () => {
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const current = await getActiveSettings(targetDb);
      const updated: UserSetting = {
        ...current,
        ...patch,
        updated_at: nowIso(),
        device_id: deviceId,
      };
      await targetDb.settings.put(updated);
      return updated;
    }
  );
}

export async function updateLocalMeta(
  patch: Partial<Omit<LocalMeta, 'id'>>,
  targetDb: KaelNichijouDB = db
): Promise<LocalMeta> {
  await ensureInitialData(targetDb);
  await targetDb.localMeta.update('singleton', patch);
  const updated = await targetDb.localMeta.get('singleton');
  if (!updated) throw new Error('LocalMeta missing after initialization');
  return updated;
}

// ============================================================================
// Airdrops & Schedule Integration
// ============================================================================

export function normalizeAirdropUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Link airdrop wajib diisi.');
  }
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z]+:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error('Format link airdrop tidak valid.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Link airdrop harus diawali dengan http:// atau https://.');
  }
  return parsed.toString();
}

export interface SaveAirdropInput {
  id?: string;
  name: string;
  url: string;
  kind: string;
  tge_date: string | null;
  capital_usd: number;
  status: AirdropStatus;
  notes?: string;
  schedule_enabled?: boolean;
  schedule_time?: string | null;
  schedule_duration_minutes?: number;
  schedule_weekdays?: WeekdayKey[];
  schedule_category_id?: string | null;
}

export async function saveAirdrop(
  input: SaveAirdropInput,
  targetDb: KaelNichijouDB = db
): Promise<AirdropItem> {
  const safeUrl = normalizeAirdropUrl(input.url);
  const capital = Number.isFinite(input.capital_usd)
    ? Math.max(0, Number(input.capital_usd))
    : 0;

  return targetDb.transaction(
    'rw',
    [targetDb.airdrops, targetDb.localMeta, targetDb.settings, targetDb.categories],
    async () => {
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();

      if (input.id) {
        const existing = await targetDb.airdrops.get(input.id);
        if (existing) {
          const updated: AirdropItem = {
            ...existing,
            name: input.name.trim(),
            url: safeUrl,
            kind: input.kind.trim() || 'Testnet',
            tge_date: input.tge_date || null,
            capital_usd: capital,
            status: input.status,
            notes: (input.notes ?? '').trim(),
            schedule_enabled: input.schedule_enabled ?? existing.schedule_enabled,
            schedule_time:
              input.schedule_time !== undefined
                ? input.schedule_time
                : existing.schedule_time,
            schedule_duration_minutes: Math.max(
              5,
              Math.round(
                input.schedule_duration_minutes ?? existing.schedule_duration_minutes
              )
            ),
            schedule_weekdays:
              input.schedule_weekdays ?? existing.schedule_weekdays,
            schedule_category_id:
              input.schedule_category_id !== undefined
                ? input.schedule_category_id
                : existing.schedule_category_id,
            deleted_at: null,
            updated_at: now,
            device_id: deviceId,
          };
          await targetDb.airdrops.put(updated);
          return updated;
        }
      }

      const created: AirdropItem = {
        ...makeBase(deviceId, now, input.id),
        name: input.name.trim(),
        url: safeUrl,
        kind: input.kind.trim() || 'Testnet',
        tge_date: input.tge_date || null,
        capital_usd: capital,
        status: input.status,
        notes: (input.notes ?? '').trim(),
        schedule_enabled: input.schedule_enabled ?? false,
        schedule_time: input.schedule_time ?? null,
        schedule_duration_minutes: Math.max(
          5,
          Math.round(input.schedule_duration_minutes ?? 15)
        ),
        schedule_weekdays: input.schedule_weekdays ?? [],
        schedule_category_id: input.schedule_category_id ?? null,
      };
      await targetDb.airdrops.put(created);
      return created;
    }
  );
}

export async function softDeleteAirdrop(
  id: string,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.airdrops, targetDb.localMeta, targetDb.settings, targetDb.categories],
    async () => {
      const existing = await targetDb.airdrops.get(id);
      if (!existing) return;
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      const now = nowIso();
      await targetDb.airdrops.put({
        ...existing,
        deleted_at: now,
        updated_at: now,
        device_id: deviceId,
      });
    }
  );
}

export async function restoreAirdrop(
  id: string,
  targetDb: KaelNichijouDB = db
): Promise<void> {
  await targetDb.transaction(
    'rw',
    [targetDb.airdrops, targetDb.localMeta, targetDb.settings, targetDb.categories],
    async () => {
      const existing = await targetDb.airdrops.get(id);
      if (!existing) return;
      const deviceId = await getDeviceIdAndMarkDirty(targetDb);
      await targetDb.airdrops.put({
        ...existing,
        deleted_at: null,
        updated_at: nowIso(),
        device_id: deviceId,
      });
    }
  );
}

export async function addAirdropToTemplate(
  input: {
    airdrop: AirdropItem;
    templateId: string;
    startTime: string;
    durationMinutes: number;
    effectiveFrom: string;
    categoryId: string | null;
  },
  targetDb: KaelNichijouDB = db
): Promise<void> {
  const tpl = await targetDb.dayTemplates.get(input.templateId);
  if (!tpl || tpl.deleted_at !== null) {
    throw new Error('Template tujuan tidak ditemukan.');
  }

  const versions = await targetDb.templateVersions
    .where('template_id')
    .equals(tpl.id)
    .filter((v) => v.deleted_at === null && v.effective_from <= input.effectiveFrom)
    .toArray();

  const latestVersion = versions.sort((a, b) => {
    const cmp = b.effective_from.localeCompare(a.effective_from);
    return cmp !== 0 ? cmp : b.created_at.localeCompare(a.created_at);
  })[0];

  const existingSlots = latestVersion
    ? await targetDb.templateSlots
        .where('version_id')
        .equals(latestVersion.id)
        .filter((s) => s.deleted_at === null)
        .toArray()
    : [];

  const mergedSlots: SlotDraftInput[] = [
    ...existingSlots.map((s) => ({
      start_time: s.start_time,
      duration_minutes: s.duration_minutes,
      title: s.title,
      category_id: s.category_id,
      color: s.color,
      icon: s.icon,
      sort_order: s.sort_order,
      airdrop_id: s.airdrop_id ?? null,
    })),
    {
      start_time: input.startTime,
      duration_minutes: Math.max(5, Math.round(input.durationMinutes)),
      title: `Airdrop: ${input.airdrop.name}`,
      category_id: input.categoryId,
      color: 'cyan',
      icon: 'sparkles',
      airdrop_id: input.airdrop.id,
    },
  ];

  await saveTemplateWithVersion(
    {
      templateId: tpl.id,
      name: tpl.name,
      effectiveFrom: input.effectiveFrom,
      slots: mergedSlots,
    },
    targetDb
  );
}

export async function addAirdropToSingleDay(
  input: {
    airdrop: AirdropItem;
    date: string;
    startTime: string;
    durationMinutes: number;
    categoryId: string | null;
  },
  targetDb: KaelNichijouDB = db
): Promise<void> {
  const existing = await targetDb.dayOverrides
    .where('date')
    .equals(input.date)
    .filter((o) => o.deleted_at === null)
    .first();

  const currentPatch: DayOverridePatch =
    existing?.kind === 'custom_slots' && existing.patch
      ? existing.patch
      : { removed_slot_ids: [], modified_slots: [], added_slots: [] };

  const newSlot = {
    id: crypto.randomUUID(),
    start_time: input.startTime,
    duration_minutes: Math.max(5, Math.round(input.durationMinutes)),
    title: `Airdrop: ${input.airdrop.name}`,
    category_id: input.categoryId,
    color: 'cyan' as CategoryColorKey,
    icon: 'sparkles' as CategoryIconKey,
    plan_id: null,
    airdrop_id: input.airdrop.id,
  };

  await saveDayOverride(
    {
      date: input.date,
      kind: 'custom_slots',
      note: existing?.note || 'Termasuk slot airdrop',
      patch: {
        removed_slot_ids: currentPatch.removed_slot_ids,
        modified_slots: currentPatch.modified_slots,
        added_slots: [...currentPatch.added_slots, newSlot],
      },
    },
    targetDb
  );
}
