import type { KaelNichijouDB } from '@/db/database';
import { mergeEntityLists } from '@/domain/syncEngine';
import type {
  AirdropItem,
  Category,
  DayOverride,
  DayTemplate,
  SchedulePlan,
  SlotLog,
  Task,
  TemplateSlot,
  TemplateVersion,
  UserSetting,
} from '@/types/models';

export interface KaelExportPayload {
  schema_version: 1;
  app: 'KaelNichijou';
  exported_at: string;
  data: {
    categories: Category[];
    tasks: Task[];
    dayTemplates: DayTemplate[];
    templateVersions: TemplateVersion[];
    templateSlots: TemplateSlot[];
    schedulePlans: SchedulePlan[];
    dayOverrides: DayOverride[];
    slotLogs: SlotLog[];
    settings: UserSetting[];
    airdrops?: AirdropItem[];
  };
}

export async function buildExportPayload(targetDb: KaelNichijouDB): Promise<KaelExportPayload> {
  const [
    categories,
    tasks,
    dayTemplates,
    templateVersions,
    templateSlots,
    schedulePlans,
    dayOverrides,
    slotLogs,
    settings,
    airdrops,
  ] = await Promise.all([
    targetDb.categories.toArray(),
    targetDb.tasks.toArray(),
    targetDb.dayTemplates.toArray(),
    targetDb.templateVersions.toArray(),
    targetDb.templateSlots.toArray(),
    targetDb.schedulePlans.toArray(),
    targetDb.dayOverrides.toArray(),
    targetDb.slotLogs.toArray(),
    targetDb.settings.toArray(),
    targetDb.airdrops.toArray(),
  ]);

  return {
    schema_version: 1,
    app: 'KaelNichijou',
    exported_at: new Date().toISOString(),
    data: {
      categories,
      tasks,
      dayTemplates,
      templateVersions,
      templateSlots,
      schedulePlans,
      dayOverrides,
      slotLogs,
      settings,
      airdrops,
    },
  };
}

export type ValidationResult =
  | { ok: true; payload: KaelExportPayload }
  | { ok: false; error: string };

const REQUIRED_ARRAYS = [
  'categories',
  'tasks',
  'dayTemplates',
  'templateVersions',
  'templateSlots',
  'schedulePlans',
  'dayOverrides',
  'slotLogs',
  'settings',
] as const;

export function validateImportPayload(rawText: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'File bukan format JSON yang valid. Pastikan kamu memilih file backup KaelNichijou.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Struktur file tidak dikenali.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'KaelNichijou' || obj.schema_version !== 1) {
    return {
      ok: false,
      error: 'Versi atau format backup tidak kompatibel dengan KaelNichijou v1.',
    };
  }

  if (!obj.data || typeof obj.data !== 'object') {
    return { ok: false, error: 'Bagian data tidak ditemukan di dalam file backup.' };
  }

  const dataObj = obj.data as Record<string, unknown>;
  for (const key of REQUIRED_ARRAYS) {
    if (!Array.isArray(dataObj[key])) {
      return {
        ok: false,
        error: `Data "${key}" tidak lengkap atau rusak di dalam file backup.`,
      };
    }
  }

  return { ok: true, payload: parsed as KaelExportPayload };
}

export async function importPayloadToDb(
  targetDb: KaelNichijouDB,
  payload: KaelExportPayload,
  mode: 'replace' | 'merge'
): Promise<void> {
  const { data } = payload;

  await targetDb.transaction(
    'rw',
    [
      targetDb.categories,
      targetDb.tasks,
      targetDb.dayTemplates,
      targetDb.templateVersions,
      targetDb.templateSlots,
      targetDb.schedulePlans,
      targetDb.dayOverrides,
      targetDb.slotLogs,
      targetDb.settings,
      targetDb.airdrops,
      targetDb.evalDrafts,
      targetDb.localMeta,
    ],
    async () => {
      const importedAirdrops = Array.isArray(data.airdrops) ? data.airdrops : [];
      if (mode === 'replace') {
        await Promise.all([
          targetDb.categories.clear(),
          targetDb.tasks.clear(),
          targetDb.dayTemplates.clear(),
          targetDb.templateVersions.clear(),
          targetDb.templateSlots.clear(),
          targetDb.schedulePlans.clear(),
          targetDb.dayOverrides.clear(),
          targetDb.slotLogs.clear(),
          targetDb.settings.clear(),
          targetDb.airdrops.clear(),
          targetDb.evalDrafts.clear(),
        ]);

        await Promise.all([
          targetDb.categories.bulkPut(data.categories),
          targetDb.tasks.bulkPut(data.tasks),
          targetDb.dayTemplates.bulkPut(data.dayTemplates),
          targetDb.templateVersions.bulkPut(data.templateVersions),
          targetDb.templateSlots.bulkPut(data.templateSlots),
          targetDb.schedulePlans.bulkPut(data.schedulePlans),
          targetDb.dayOverrides.bulkPut(data.dayOverrides),
          targetDb.slotLogs.bulkPut(data.slotLogs),
          targetDb.settings.bulkPut(data.settings),
          targetDb.airdrops.bulkPut(importedAirdrops),
        ]);
      } else {
        const [
          localCats,
          localTasks,
          localTpls,
          localVers,
          localSlots,
          localPlans,
          localOverrides,
          localLogs,
          localSettings,
          localAirdrops,
        ] = await Promise.all([
          targetDb.categories.toArray(),
          targetDb.tasks.toArray(),
          targetDb.dayTemplates.toArray(),
          targetDb.templateVersions.toArray(),
          targetDb.templateSlots.toArray(),
          targetDb.schedulePlans.toArray(),
          targetDb.dayOverrides.toArray(),
          targetDb.slotLogs.toArray(),
          targetDb.settings.toArray(),
          targetDb.airdrops.toArray(),
        ]);

        await Promise.all([
          targetDb.categories.bulkPut(mergeEntityLists(localCats, data.categories)),
          targetDb.tasks.bulkPut(mergeEntityLists(localTasks, data.tasks)),
          targetDb.dayTemplates.bulkPut(mergeEntityLists(localTpls, data.dayTemplates)),
          targetDb.templateVersions.bulkPut(mergeEntityLists(localVers, data.templateVersions)),
          targetDb.templateSlots.bulkPut(mergeEntityLists(localSlots, data.templateSlots)),
          targetDb.schedulePlans.bulkPut(mergeEntityLists(localPlans, data.schedulePlans)),
          targetDb.dayOverrides.bulkPut(mergeEntityLists(localOverrides, data.dayOverrides)),
          targetDb.slotLogs.bulkPut(mergeEntityLists(localLogs, data.slotLogs)),
          targetDb.settings.bulkPut(mergeEntityLists(localSettings, data.settings)),
          targetDb.airdrops.bulkPut(mergeEntityLists(localAirdrops, importedAirdrops)),
        ]);
      }

      const meta = await targetDb.localMeta.get('singleton');
      if (meta?.sync_enabled) {
        await targetDb.localMeta.update('singleton', { has_pending_changes: true });
      }
    }
  );
}

function escapeCsvCell(value: string): string {
  const needsQuotes = /[",\r\n]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

const STATUS_LABEL_ID: Record<SlotLog['status'], string> = {
  done: 'Selesai',
  partial: 'Sebagian',
  skipped: 'Dilewati',
};

export function buildEvaluationsCsv(
  slotLogs: SlotLog[],
  categories: Category[]
): string {
  const catMap = new Map<string, string>();
  for (const c of categories) {
    if (c.deleted_at === null) catMap.set(c.id, c.name);
  }

  const header = [
    'Tanggal',
    'Jam Mulai',
    'Durasi Rencana (mnt)',
    'Judul Slot',
    'Kategori',
    'Dihitung Statistik',
    'Status',
    'Durasi Aktual (mnt)',
    'Catatan',
  ];

  const rows = slotLogs
    .filter((l) => l.deleted_at === null)
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return a.snapshot_start_time.localeCompare(b.snapshot_start_time);
    })
    .map((l) => [
      l.date,
      l.snapshot_start_time,
      String(l.snapshot_duration_minutes),
      l.snapshot_title,
      l.snapshot_category_id ? catMap.get(l.snapshot_category_id) ?? '' : '',
      l.snapshot_counts_toward_stats ? 'Ya' : 'Tidak',
      STATUS_LABEL_ID[l.status],
      l.actual_duration_minutes !== null ? String(l.actual_duration_minutes) : '',
      l.notes,
    ]);

  const lines = [
    header.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];

  // UTF-8 BOM ensures Excel / mobile sheets render Japanese notes cleanly
  return '\uFEFF' + lines.join('\r\n');
}
