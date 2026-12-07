export type Priority = 'low' | 'medium' | 'high';
export type SlotEvalStatus = 'done' | 'partial' | 'skipped';
export type AirdropStatus = 'active' | 'waiting_tge' | 'claimable' | 'done';
export type ThemePreference = 'dark' | 'light' | 'system';
export type SyncStatus = 'synced' | 'pending' | 'offline' | 'needs_code' | 'error';

export type CategoryColorKey =
  | 'violet'
  | 'cyan'
  | 'pink'
  | 'emerald'
  | 'amber'
  | 'blue'
  | 'slate';

export type CategoryIconKey =
  | 'book'
  | 'briefcase'
  | 'home'
  | 'coffee'
  | 'code'
  | 'sparkles'
  | 'heart'
  | 'dumbbell';

export interface BaseEntity {
  id: string;
  created_at: string; // UTC ISO
  updated_at: string; // UTC ISO
  deleted_at: string | null;
  device_id: string;
}

export interface Category extends BaseEntity {
  name: string;
  color: CategoryColorKey;
  icon: CategoryIconKey;
  counts_toward_stats: boolean;
}

export interface Task extends BaseEntity {
  title: string;
  notes: string;
  due_date: string | null; // YYYY-MM-DD local
  priority: Priority;
  completed: boolean;
  completed_at: string | null; // UTC ISO
  category_id: string | null;
}

export interface DayTemplate extends BaseEntity {
  name: string;
}

export interface TemplateVersion extends BaseEntity {
  template_id: string;
  effective_from: string; // YYYY-MM-DD local
}

export interface TemplateSlot extends BaseEntity {
  template_id: string;
  version_id: string;
  start_time: string; // HH:mm 24h
  duration_minutes: number;
  title: string;
  category_id: string | null;
  color: CategoryColorKey | null;
  icon: CategoryIconKey | null;
  sort_order: number;
  airdrop_id?: string | null;
}

/** Weekday key: "0" (Minggu) .. "6" (Sabtu) */
export type WeekdayKey = '0' | '1' | '2' | '3' | '4' | '5' | '6';

export interface SchedulePlan extends BaseEntity {
  name: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  default_template_id: string;
  weekday_template_ids: Partial<Record<WeekdayKey, string>>;
  active: boolean;
}

export interface OverrideSlotDraft {
  id: string; // matches original slot id if modified, or new uuid if added
  start_time: string;
  duration_minutes: number;
  title: string;
  category_id: string | null;
  color: CategoryColorKey | null;
  icon: CategoryIconKey | null;
  plan_id: string | null;
  airdrop_id?: string | null;
}

export interface DayOverridePatch {
  removed_slot_ids: string[];
  modified_slots: OverrideSlotDraft[];
  added_slots: OverrideSlotDraft[];
}

export type DayOverrideKind = 'holiday' | 'custom_slots';

export interface DayOverride extends BaseEntity {
  date: string; // YYYY-MM-DD
  kind: DayOverrideKind;
  note: string;
  patch: DayOverridePatch | null;
}

export interface SlotLog extends BaseEntity {
  date: string; // YYYY-MM-DD
  plan_id: string | null;
  slot_id: string;
  airdrop_id?: string | null;
  snapshot_title: string;
  snapshot_start_time: string; // HH:mm
  snapshot_duration_minutes: number;
  snapshot_category_id: string | null;
  snapshot_counts_toward_stats: boolean;
  status: SlotEvalStatus;
  notes: string;
  actual_duration_minutes: number | null;
}

export interface AirdropItem extends BaseEntity {
  name: string;
  url: string;
  kind: string;
  tge_date: string | null; // YYYY-MM-DD local
  capital_usd: number; // default 0
  status: AirdropStatus;
  notes: string;
  schedule_enabled: boolean;
  schedule_time: string | null; // HH:mm 24h
  schedule_duration_minutes: number;
  schedule_weekdays: WeekdayKey[]; // empty = every day
  schedule_category_id: string | null;
}

export interface UserSetting extends BaseEntity {
  reminder_enabled: boolean;
  reminder_time: string; // HH:mm
  slot_reminder_enabled: boolean;
  slot_reminder_minutes_before: number;
  streak_threshold: number; // 10..100
  theme: ThemePreference;
  timezone: string;
}

export interface LocalMeta {
  id: 'singleton';
  device_id: string;
  access_code_hash: string | null;
  lock_code_hash?: string | null;
  sync_enabled: boolean;
  last_sync_at: string | null;
  has_pending_changes: boolean;
  first_evaluation_saved: boolean;
  install_banner_dismissed: boolean;
}

export interface EvaluationDraftEntry {
  slot_id: string;
  status: SlotEvalStatus | null;
  notes: string;
  actual_duration_minutes: number | null;
}

export interface EvaluationDraft {
  date: string; // YYYY-MM-DD (primary key)
  updated_at: string;
  entries: Record<string, EvaluationDraftEntry>;
}

export type SyncableTableName =
  | 'categories'
  | 'tasks'
  | 'dayTemplates'
  | 'templateVersions'
  | 'templateSlots'
  | 'schedulePlans'
  | 'dayOverrides'
  | 'slotLogs'
  | 'settings'
  | 'airdrops';
