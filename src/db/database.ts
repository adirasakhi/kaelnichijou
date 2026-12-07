import Dexie, { type EntityTable } from 'dexie';
import type {
  AirdropItem,
  Category,
  DayOverride,
  DayTemplate,
  EvaluationDraft,
  LocalMeta,
  SchedulePlan,
  SlotLog,
  Task,
  TemplateSlot,
  TemplateVersion,
  UserSetting,
} from '@/types/models';

export class KaelNichijouDB extends Dexie {
  categories!: EntityTable<Category, 'id'>;
  tasks!: EntityTable<Task, 'id'>;
  dayTemplates!: EntityTable<DayTemplate, 'id'>;
  templateVersions!: EntityTable<TemplateVersion, 'id'>;
  templateSlots!: EntityTable<TemplateSlot, 'id'>;
  schedulePlans!: EntityTable<SchedulePlan, 'id'>;
  dayOverrides!: EntityTable<DayOverride, 'id'>;
  slotLogs!: EntityTable<SlotLog, 'id'>;
  settings!: EntityTable<UserSetting, 'id'>;
  airdrops!: EntityTable<AirdropItem, 'id'>;

  // Local-only tables (excluded from cloud sync & JSON backups)
  localMeta!: EntityTable<LocalMeta, 'id'>;
  evalDrafts!: EntityTable<EvaluationDraft, 'date'>;

  constructor(name = 'KaelNichijouDB') {
    super(name);
    this.version(1).stores({
      categories: 'id, updated_at, deleted_at, name',
      tasks: 'id, updated_at, deleted_at, due_date, completed, category_id',
      dayTemplates: 'id, updated_at, deleted_at',
      templateVersions: 'id, updated_at, deleted_at, template_id, effective_from',
      templateSlots: 'id, updated_at, deleted_at, template_id, version_id, sort_order',
      schedulePlans: 'id, updated_at, deleted_at, start_date, end_date, active',
      dayOverrides: 'id, updated_at, deleted_at, date, kind',
      slotLogs: 'id, updated_at, deleted_at, date, plan_id, slot_id',
      settings: 'id, updated_at, deleted_at',
      localMeta: 'id',
      evalDrafts: 'date',
    });
    this.version(2).stores({
      categories: 'id, updated_at, deleted_at, name',
      tasks: 'id, updated_at, deleted_at, due_date, completed, category_id',
      dayTemplates: 'id, updated_at, deleted_at',
      templateVersions: 'id, updated_at, deleted_at, template_id, effective_from',
      templateSlots: 'id, updated_at, deleted_at, template_id, version_id, sort_order',
      schedulePlans: 'id, updated_at, deleted_at, start_date, end_date, active',
      dayOverrides: 'id, updated_at, deleted_at, date, kind',
      slotLogs: 'id, updated_at, deleted_at, date, plan_id, slot_id',
      settings: 'id, updated_at, deleted_at',
      airdrops: 'id, updated_at, deleted_at, status, tge_date, schedule_enabled',
      localMeta: 'id',
      evalDrafts: 'date',
    });
  }
}

export const db = new KaelNichijouDB();

export const DEFAULT_SETTING_ID = '00000000-0000-4000-8000-000000000001';

const STARTER_CATEGORIES: Array<
  Pick<Category, 'id' | 'name' | 'color' | 'icon' | 'counts_toward_stats'>
> = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Belajar',
    color: 'violet',
    icon: 'book',
    counts_toward_stats: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    name: 'Kerja',
    color: 'cyan',
    icon: 'briefcase',
    counts_toward_stats: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    name: 'Pribadi',
    color: 'pink',
    icon: 'home',
    counts_toward_stats: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    name: 'Istirahat',
    color: 'slate',
    icon: 'coffee',
    counts_toward_stats: false,
  },
];

let initPromise: Promise<LocalMeta> | null = null;

/**
 * Ensures device_id, default settings, and starter categories exist on first run.
 * Never creates fake tasks, templates, schedule plans, or evaluation logs.
 */
export async function ensureInitialData(targetDb: KaelNichijouDB = db): Promise<LocalMeta> {
  if (targetDb === db && initPromise) {
    return initPromise;
  }

  const run = async (): Promise<LocalMeta> => {
    return targetDb.transaction(
      'rw',
      [targetDb.localMeta, targetDb.settings, targetDb.categories],
      async () => {
        const now = new Date().toISOString();
        let meta = await targetDb.localMeta.get('singleton');
        if (!meta) {
          meta = {
            id: 'singleton',
            device_id: crypto.randomUUID(),
            access_code_hash: null,
            lock_code_hash: null,
            sync_enabled: false,
            last_sync_at: null,
            has_pending_changes: false,
            first_evaluation_saved: false,
            install_banner_dismissed: false,
          };
          await targetDb.localMeta.put(meta);
        }

        const existingSetting = await targetDb.settings.get(DEFAULT_SETTING_ID);
        if (!existingSetting) {
          const allSettings = await targetDb.settings.toArray();
          if (allSettings.length === 0) {
            const setting: UserSetting = {
              id: DEFAULT_SETTING_ID,
              created_at: now,
              updated_at: now,
              deleted_at: null,
              device_id: meta.device_id,
              reminder_enabled: false,
              reminder_time: '21:00',
              slot_reminder_enabled: false,
              slot_reminder_minutes_before: 5,
              streak_threshold: 70,
              theme: 'dark',
              timezone: 'Asia/Jakarta',
            };
            await targetDb.settings.put(setting);
          }
        }

        const catCount = await targetDb.categories.count();
        if (catCount === 0) {
          const cats: Category[] = STARTER_CATEGORIES.map((c) => ({
            ...c,
            created_at: now,
            updated_at: now,
            deleted_at: null,
            device_id: meta!.device_id,
          }));
          await targetDb.categories.bulkPut(cats);
        }

        return meta;
      }
    );
  };

  if (targetDb === db) {
    initPromise = run();
    return initPromise;
  }
  return run();
}
