import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  GripVertical,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { db } from '@/db/database';
import {
  clearDayOverride,
  saveDayOverride,
  saveSchedulePlan,
  saveTemplateWithVersion,
  softDeleteSchedulePlan,
  softDeleteTemplate,
  toggleSchedulePlanActive,
  type SlotDraftInput,
} from '@/db/repositories';
import {
  addLocalDays,
  diffDaysInclusive,
  formatDurationIndonesian,
  formatIndonesianDayMonth,
  formatIndonesianFullDate,
  formatIndonesianShortDate,
  formatSlotEndTime,
  getWeekDatesMonToSun,
  parseTimeToMinutes,
  toLocalDateString,
  WEEKDAY_LABELS_ID,
  WEEKDAY_ORDER_MON_FIRST,
} from '@/domain/dateUtils';
import {
  checkPlansOverlap,
  detectSlotConflicts,
  getActiveVersionForDate,
  getPlanProgress,
  resolveDaySchedule,
  type ResolvedDaySchedule,
} from '@/domain/scheduleEngine';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import { CATEGORY_COLOR_META } from '@/ui/components/CategoryIcon';
import { DayOverrideModal } from '@/ui/components/DayOverrideModal';
import { EmptyState } from '@/ui/components/EmptyState';
import { JapaneseText } from '@/ui/components/JapaneseText';
import { ModalSheet } from '@/ui/components/ModalSheet';
import type {
  CategoryColorKey,
  DayTemplate,
  SchedulePlan,
  WeekdayKey,
} from '@/types/models';
import { cn } from '@/utils/cn';

type JadwalSubTab = 'plans' | 'templates' | 'weekly' | 'overrides';

interface EditorSlot extends SlotDraftInput {
  localKey: string;
}

export function JadwalPage() {
  const addToast = useAppStore((s) => s.addToast);
  const todayStr = toLocalDateString();

  const [subTab, setSubTab] = useState<JadwalSubTab>('plans');

  // Queries
  const categories = useLiveQuery(
    () => db.categories.filter((c) => c.deleted_at === null).toArray(),
    [],
    []
  );
  const templates = useLiveQuery(
    () => db.dayTemplates.filter((t) => t.deleted_at === null).toArray(),
    [],
    []
  );
  const versions = useLiveQuery(
    () => db.templateVersions.filter((v) => v.deleted_at === null).toArray(),
    [],
    []
  );
  const templateSlots = useLiveQuery(
    () => db.templateSlots.filter((s) => s.deleted_at === null).toArray(),
    [],
    []
  );
  const plans = useLiveQuery(
    () => db.schedulePlans.filter((p) => p.deleted_at === null).toArray(),
    [],
    []
  );
  const overrides = useLiveQuery(
    () => db.dayOverrides.filter((o) => o.deleted_at === null).toArray(),
    [],
    []
  );
  const logs = useLiveQuery(
    () => db.slotLogs.filter((l) => l.deleted_at === null).toArray(),
    [],
    []
  );
  const airdrops = useLiveQuery(
    () => db.airdrops.filter((a) => a.deleted_at === null).toArray(),
    [],
    []
  );

  const templateMap = useMemo(
    () => new Map(templates.map((t) => [t.id, t])),
    [templates]
  );

  // ============================================================================
  // Template Editor Modal State
  // ============================================================================
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | undefined>(undefined);
  const [tplName, setTplName] = useState('');
  const [tplEffectiveFrom, setTplEffectiveFrom] = useState(todayStr);
  const [editorSlots, setEditorSlots] = useState<EditorSlot[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [tplError, setTplError] = useState<string | null>(null);

  const openNewTemplate = () => {
    setEditingTemplateId(undefined);
    setTplName('');
    setTplEffectiveFrom(todayStr);
    setEditorSlots([
      {
        localKey: crypto.randomUUID(),
        start_time: '09:00',
        duration_minutes: 60,
        title: '',
        category_id: categories[0]?.id ?? null,
        color: null,
        icon: null,
      },
    ]);
    setTplError(null);
    setTplModalOpen(true);
  };

  const openEditTemplate = (tpl: DayTemplate) => {
    const ver =
      getActiveVersionForDate(tpl.id, todayStr, versions) ??
      versions
        .filter((v) => v.template_id === tpl.id)
        .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0] ??
      null;

    const currentSlots = ver
      ? templateSlots
          .filter((s) => s.version_id === ver.id)
          .sort((a, b) => a.start_time.localeCompare(b.start_time))
      : [];

    setEditingTemplateId(tpl.id);
    setTplName(tpl.name);
    setTplEffectiveFrom(todayStr);
    setEditorSlots(
      currentSlots.map((s) => ({
        localKey: s.id,
        start_time: s.start_time,
        duration_minutes: s.duration_minutes,
        title: s.title,
        category_id: s.category_id,
        color: s.color,
        icon: s.icon,
        airdrop_id: s.airdrop_id ?? null,
      }))
    );
    setTplError(null);
    setTplModalOpen(true);
  };

  const editorConflicts = useMemo(
    () =>
      detectSlotConflicts(
        editorSlots
          .filter((s) => s.title.trim().length > 0)
          .map((s) => ({
            id: s.localKey,
            title: s.title,
            start_time: s.start_time,
            duration_minutes: s.duration_minutes,
          }))
      ),
    [editorSlots]
  );

  const moveSlot = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= editorSlots.length) return;
    setEditorSlots((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSaveTemplate = async () => {
    if (!tplName.trim()) {
      setTplError('Nama template wajib diisi.');
      return;
    }
    const validSlots = editorSlots.filter((s) => s.title.trim().length > 0);
    if (validSlots.length === 0) {
      setTplError('Tambahkan minimal satu slot kegiatan dengan judul yang jelas.');
      return;
    }

    await saveTemplateWithVersion({
      templateId: editingTemplateId,
      name: tplName.trim(),
      effectiveFrom: tplEffectiveFrom || todayStr,
      slots: validSlots,
    });
    setTplModalOpen(false);
    addToast({
      message: editingTemplateId
        ? `Template diperbarui mulai ${formatIndonesianShortDate(tplEffectiveFrom)}.`
        : `Template "${tplName.trim()}" tersimpan.`,
      tone: 'success',
    });
  };

  // ============================================================================
  // Schedule Plan Modal State
  // ============================================================================
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | undefined>(undefined);
  const [planName, setPlanName] = useState('');
  const [planStartDate, setPlanStartDate] = useState(todayStr);
  const [planDurationDays, setPlanDurationDays] = useState(60);
  const [planEndDate, setPlanEndDate] = useState(addLocalDays(todayStr, 59));
  const [planDefaultTplId, setPlanDefaultTplId] = useState('');
  const [weekdayTplIds, setWeekdayTplIds] = useState<Partial<Record<WeekdayKey, string>>>({});
  const [showWeekdayOverrides, setShowWeekdayOverrides] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const openNewPlan = () => {
    if (templates.length === 0) {
      addToast({
        message: 'Buat satu template hari terlebih dahulu sebelum membuat rencana.',
        tone: 'warning',
      });
      setSubTab('templates');
      openNewTemplate();
      return;
    }
    setEditingPlanId(undefined);
    setPlanName('');
    setPlanStartDate(todayStr);
    setPlanDurationDays(60);
    setPlanEndDate(addLocalDays(todayStr, 59));
    setPlanDefaultTplId(templates[0].id);
    setWeekdayTplIds({});
    setShowWeekdayOverrides(false);
    setPlanError(null);
    setPlanModalOpen(true);
  };

  const openEditPlan = (plan: SchedulePlan) => {
    setEditingPlanId(plan.id);
    setPlanName(plan.name);
    setPlanStartDate(plan.start_date);
    setPlanEndDate(plan.end_date);
    setPlanDurationDays(Math.max(1, diffDaysInclusive(plan.start_date, plan.end_date)));
    setPlanDefaultTplId(plan.default_template_id);
    setWeekdayTplIds(plan.weekday_template_ids ?? {});
    setShowWeekdayOverrides(Object.keys(plan.weekday_template_ids ?? {}).length > 0);
    setPlanError(null);
    setPlanModalOpen(true);
  };

  const planOverlapWarnings = useMemo(() => {
    if (!planModalOpen || !planDefaultTplId || !planStartDate || !planEndDate) return [];
    return checkPlansOverlap(
      {
        id: editingPlanId ?? '__new__',
        name: planName || 'Rencana baru',
        start_date: planStartDate,
        end_date: planEndDate,
        default_template_id: planDefaultTplId,
        weekday_template_ids: weekdayTplIds,
        active: true,
      },
      plans,
      versions,
      templateSlots
    );
  }, [
    planModalOpen,
    editingPlanId,
    planName,
    planStartDate,
    planEndDate,
    planDefaultTplId,
    weekdayTplIds,
    plans,
    versions,
    templateSlots,
  ]);

  const handleSavePlan = async () => {
    if (!planName.trim()) {
      setPlanError('Nama rencana wajib diisi.');
      return;
    }
    if (!planDefaultTplId) {
      setPlanError('Pilih template default terlebih dahulu.');
      return;
    }
    if (planEndDate < planStartDate) {
      setPlanError('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }

    const cleanWeekdays: Partial<Record<WeekdayKey, string>> = {};
    for (const [k, v] of Object.entries(weekdayTplIds)) {
      if (v) cleanWeekdays[k as WeekdayKey] = v;
    }

    await saveSchedulePlan({
      id: editingPlanId,
      name: planName.trim(),
      start_date: planStartDate,
      end_date: planEndDate,
      default_template_id: planDefaultTplId,
      weekday_template_ids: cleanWeekdays,
      active: true,
    });
    setPlanModalOpen(false);
    addToast({
      message: editingPlanId
        ? 'Rencana jadwal diperbarui.'
        : `Rencana "${planName.trim()}" diterapkan untuk ${diffDaysInclusive(planStartDate, planEndDate)} hari.`,
      tone: 'success',
    });
  };

  // ============================================================================
  // Weekly Grid & Single-Day Override State
  // ============================================================================
  const [weekAnchor, setWeekAnchor] = useState(todayStr);
  const weekDates = useMemo(() => getWeekDatesMonToSun(weekAnchor), [weekAnchor]);

  const weeklyResolved = useMemo<ResolvedDaySchedule[]>(() => {
    return weekDates.map((date) =>
      resolveDaySchedule({
        date,
        plans,
        versions,
        templateSlots,
        overrides,
        logs,
        categories,
        airdrops,
      })
    );
  }, [weekDates, plans, versions, templateSlots, overrides, logs, categories, airdrops]);

  const weeklyHourRange = useMemo(() => {
    let minHour = 7;
    let maxHour = 22;
    for (const day of weeklyResolved) {
      for (const s of day.slots) {
        const startH = Math.floor(parseTimeToMinutes(s.start_time) / 60);
        const endH = Math.ceil((parseTimeToMinutes(s.start_time) + s.duration_minutes) / 60);
        if (startH < minHour) minHour = startH;
        if (endH > maxHour) maxHour = endH;
      }
    }
    return { minHour: Math.max(0, minHour), maxHour: Math.min(24, maxHour) };
  }, [weeklyResolved]);

  const [overrideModalDate, setOverrideModalDate] = useState<string | null>(null);
  const overrideModalResolved = useMemo(() => {
    if (!overrideModalDate) return null;
    return resolveDaySchedule({
      date: overrideModalDate,
      plans,
      versions,
      templateSlots,
      overrides,
      logs,
      categories,
      airdrops,
    });
  }, [overrideModalDate, plans, versions, templateSlots, overrides, logs, categories, airdrops]);

  // Quick holiday form in overrides tab
  const [holidayDateInput, setHolidayDateInput] = useState(todayStr);
  const [holidayNoteInput, setHolidayNoteInput] = useState('');

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-text-primary">
            Jadwal
          </h1>
          <p className="text-sm text-text-secondary">
            Buat template sekali, terapkan ke rentang hari, atau tinjau kalender mingguan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={openNewTemplate}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Template baru</span>
          </Button>
          <Button onClick={openNewPlan}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Rencana baru</span>
          </Button>
        </div>
      </header>

      {/* Sub-navigation tabs */}
      <div
        role="tablist"
        aria-label="Bagian jadwal"
        className="inline-flex flex-wrap gap-1.5 p-1 rounded-card bg-surface border border-border"
      >
        {(
          [
            ['plans', 'Rencana'],
            ['templates', 'Template hari'],
            ['weekly', 'Kalender mingguan'],
            ['overrides', 'Libur & pengecualian'],
          ] as Array<[JadwalSubTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={subTab === key}
            onClick={() => setSubTab(key)}
            className={cn(
              'min-h-[40px] px-3.5 rounded-control text-sm font-medium transition-colors',
              subTab === key
                ? 'bg-primary-soft text-text-primary border border-primary/40'
                : 'text-text-secondary hover:text-text-primary border border-transparent'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: RENCANA JADWAL */}
      {subTab === 'plans' && (
        <section aria-label="Daftar rencana jadwal" className="space-y-4">
          {plans.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="w-5 h-5" />}
              title="Belum ada rencana jadwal"
              description="Buat template kegiatan lalu terapkan ke rentang tanggal (misalnya 60 hari untuk persiapan ujian atau kebiasaan harian)."
              action={
                <Button onClick={openNewPlan}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Buat rencana baru</span>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {plans.map((plan) => {
                const tpl = templateMap.get(plan.default_template_id);
                const progress = getPlanProgress(plan, todayStr);
                const hasWeekdayCustom =
                  Object.keys(plan.weekday_template_ids ?? {}).length > 0;

                return (
                  <article
                    key={plan.id}
                    className={cn(
                      'rounded-card border bg-surface p-5 space-y-4',
                      plan.active ? 'border-border' : 'border-border/60 opacity-75'
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-text-primary truncate">
                            <JapaneseText text={plan.name} />
                          </h2>
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[11px] font-medium border',
                              plan.active
                                ? 'bg-success-soft text-success border-success/30'
                                : 'bg-muted text-text-secondary border-border'
                            )}
                          >
                            {plan.active ? 'Aktif' : 'Dijeda'}
                          </span>
                        </div>
                        <p className="text-xs text-text-secondary tabular-nums">
                          {formatIndonesianShortDate(plan.start_date)} –{' '}
                          {formatIndonesianShortDate(plan.end_date)} ({progress.totalDays}{' '}
                          hari)
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void toggleSchedulePlanActive(plan.id, !plan.active)
                          }
                          aria-label={plan.active ? 'Jeda rencana' : 'Aktifkan rencana'}
                          title={plan.active ? 'Jeda rencana' : 'Aktifkan rencana'}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary hover:bg-muted"
                        >
                          {plan.active ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditPlan(plan)}
                          aria-label={`Ubah rencana ${plan.name}`}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary hover:bg-muted"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await softDeleteSchedulePlan(plan.id);
                            addToast({
                              message: `Rencana "${plan.name}" dihapus.`,
                              tone: 'neutral',
                            });
                          }}
                          aria-label={`Hapus rencana ${plan.name}`}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-danger hover:bg-danger-soft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="text-xs text-text-secondary space-y-1">
                      <p>
                        Template utama:{' '}
                        <span className="text-text-primary font-medium">
                          {tpl?.name ?? 'Template terhapus'}
                        </span>
                      </p>
                      {hasWeekdayCustom && (
                        <p className="text-neon-cyan">
                          Memakai template khusus untuk beberapa hari dalam seminggu
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-text-secondary">{progress.label}</span>
                        <span className="font-mono tabular-nums text-text-primary">
                          {progress.percent}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-[width] duration-300"
                          style={{ width: `${progress.percent}%` }}
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: TEMPLATE HARI */}
      {subTab === 'templates' && (
        <section aria-label="Daftar template hari" className="space-y-4">
          {templates.length === 0 ? (
            <EmptyState
              icon={<Clock className="w-5 h-5" />}
              title="Belum ada template hari"
              description="Susun jadwal satu hari (misal 09:00 Bunpou, 12:00 Istirahat, 15:00 Kanji) untuk dipakai berulang kali."
              action={
                <Button onClick={openNewTemplate}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Buat template pertama</span>
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((tpl) => {
                const ver =
                  getActiveVersionForDate(tpl.id, todayStr, versions) ??
                  versions
                    .filter((v) => v.template_id === tpl.id)
                    .sort((a, b) =>
                      b.effective_from.localeCompare(a.effective_from)
                    )[0];
                const slots = ver
                  ? templateSlots
                      .filter((s) => s.version_id === ver.id)
                      .sort((a, b) => a.start_time.localeCompare(b.start_time))
                  : [];

                return (
                  <article
                    key={tpl.id}
                    className="rounded-card border border-border bg-surface p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-text-primary">
                          {tpl.name}
                        </h2>
                        {ver && (
                          <p className="text-xs text-text-secondary">
                            {slots.length} slot · Berlaku mulai{' '}
                            {formatIndonesianShortDate(ver.effective_from)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openEditTemplate(tpl)}
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Ubah</span>
                        </Button>
                        <button
                          type="button"
                          onClick={async () => {
                            await softDeleteTemplate(tpl.id);
                            addToast({
                              message: `Template "${tpl.name}" dihapus.`,
                              tone: 'neutral',
                            });
                          }}
                          aria-label={`Hapus template ${tpl.name}`}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-danger hover:bg-danger-soft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <ul className="space-y-1.5 border-t border-border pt-3">
                      {slots.map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-2 text-xs sm:text-sm py-1"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-neon-cyan tabular-nums shrink-0">
                              {s.start_time}
                            </span>
                            <span className="text-text-primary truncate">
                              <JapaneseText text={s.title} />
                            </span>
                          </div>
                          <span className="text-xs text-text-muted tabular-nums shrink-0">
                            {formatDurationIndonesian(s.duration_minutes)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: KALENDER / GRID MINGGUAN PER JAM */}
      {subTab === 'weekly' && (
        <section aria-label="Tampilan mingguan per jam" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-3.5">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setWeekAnchor(addLocalDays(weekAnchor, -7))}
                aria-label="Minggu sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setWeekAnchor(todayStr)}
              >
                Minggu ini
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setWeekAnchor(addLocalDays(weekAnchor, 7))}
                aria-label="Minggu berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
            <p className="text-sm font-medium text-text-primary tabular-nums">
              {formatIndonesianShortDate(weekDates[0])} –{' '}
              {formatIndonesianShortDate(weekDates[6])}
            </p>
          </div>

          <p className="text-xs text-text-secondary">
            Ketuk nama hari untuk menyesuaikan jadwal khusus tanggal tersebut atau menandai hari libur.
          </p>

          {/* Horizontally scrollable inside its own container on mobile */}
          <div className="rounded-card border border-border bg-surface overflow-x-auto">
            <div className="min-w-[780px]">
              {/* Day headers */}
              <div className="grid grid-cols-[64px_repeat(7,minmax(100px,1fr))] border-b border-border bg-muted/50">
                <div className="p-2.5 text-[11px] font-mono text-text-muted">Jam</div>
                {weeklyResolved.map((day, idx) => {
                  const isToday = day.date === todayStr;
                  const weekdayKey = WEEKDAY_ORDER_MON_FIRST[idx];
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setOverrideModalDate(day.date)}
                      className={cn(
                        'p-2.5 text-left border-l border-border transition-colors hover:bg-raised',
                        isToday && 'bg-primary-soft/40'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            'text-xs font-semibold',
                            isToday ? 'text-primary-hover' : 'text-text-primary'
                          )}
                        >
                          {WEEKDAY_LABELS_ID[weekdayKey]}
                        </span>
                        {day.isHoliday && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-text-secondary border border-border">
                            Libur
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-text-secondary tabular-nums">
                        {formatIndonesianDayMonth(day.date)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Hourly grid body */}
              {(() => {
                const startHour = weeklyHourRange.minHour;
                const endHour = weeklyHourRange.maxHour;
                const hours = Array.from(
                  { length: Math.max(1, endHour - startHour) },
                  (_, i) => startHour + i
                );
                const rowHeight = 48; // px per hour
                const totalHeight = hours.length * rowHeight;

                return (
                  <div
                    className="grid grid-cols-[64px_repeat(7,minmax(100px,1fr))] relative"
                    style={{ height: `${totalHeight}px` }}
                  >
                    {/* Left hour labels */}
                    <div className="relative border-r border-border">
                      {hours.map((h) => (
                        <div
                          key={h}
                          style={{ height: `${rowHeight}px` }}
                          className="border-b border-border/50 px-2 pt-1 text-[11px] font-mono text-text-muted tabular-nums"
                        >
                          {String(h).padStart(2, '0')}:00
                        </div>
                      ))}
                    </div>

                    {/* 7 Day columns */}
                    {weeklyResolved.map((day) => (
                      <div
                        key={day.date}
                        className={cn(
                          'relative border-r last:border-r-0 border-border',
                          day.isHoliday && 'bg-muted/30'
                        )}
                      >
                        {hours.map((h) => (
                          <div
                            key={h}
                            style={{ height: `${rowHeight}px` }}
                            className="border-b border-border/40"
                          />
                        ))}

                        {day.isHoliday ? (
                          <div className="absolute inset-2 flex items-center justify-center text-center">
                            <span className="text-xs text-text-muted px-2 py-1 rounded bg-surface border border-border">
                              Hari libur
                            </span>
                          </div>
                        ) : (
                          day.slots.map((slot) => {
                            const startMin = parseTimeToMinutes(slot.start_time);
                            const topPx =
                              ((startMin - startHour * 60) / 60) * rowHeight;
                            const heightPx = Math.max(
                              24,
                              (slot.duration_minutes / 60) * rowHeight - 2
                            );
                            const colorMeta = CATEGORY_COLOR_META[slot.color];

                            return (
                              <Link
                                key={slot.slot_id}
                                to={`/evaluasi/${day.date}`}
                                title={`${slot.start_time}–${slot.end_time} ${slot.title}`}
                                style={{
                                  top: `${Math.max(0, topPx)}px`,
                                  height: `${heightPx}px`,
                                }}
                                className={cn(
                                  'absolute left-1 right-1 rounded-md border border-border bg-raised/95 px-1.5 py-1 overflow-hidden border-l-[3px] hover:border-primary transition-colors',
                                  colorMeta.borderClass
                                )}
                              >
                                <p className="text-[10px] font-mono text-neon-cyan tabular-nums leading-tight">
                                  {slot.start_time}
                                </p>
                                <p className="text-[11px] font-medium text-text-primary truncate leading-tight">
                                  <JapaneseText text={slot.title} />
                                </p>
                              </Link>
                            );
                          })
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: HARI LIBUR & PENGECUALIAN */}
      {subTab === 'overrides' && (
        <section aria-label="Hari libur dan pengecualian" className="space-y-4">
          <div className="rounded-card border border-border bg-surface p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-text-primary">
                Tandai hari libur
              </h2>
              <p className="text-xs text-text-secondary mt-0.5">
                Slot di hari libur tidak dihitung ke persentase selesai dan tidak memutus streak.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label
                  htmlFor="holiday-date-picker"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Tanggal
                </label>
                <input
                  id="holiday-date-picker"
                  type="date"
                  value={holidayDateInput}
                  onChange={(e) => setHolidayDateInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
                />
              </div>
              <div className="sm:col-span-5">
                <label
                  htmlFor="holiday-note-picker"
                  className="block text-xs font-medium text-text-secondary mb-1"
                >
                  Catatan (opsional)
                </label>
                <input
                  id="holiday-note-picker"
                  type="text"
                  value={holidayNoteInput}
                  onChange={(e) => setHolidayNoteInput(e.target.value)}
                  placeholder="Contoh: Libur nasional / istirahat penuh"
                  className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <Button
                  className="w-full"
                  onClick={async () => {
                    await saveDayOverride({
                      date: holidayDateInput,
                      kind: 'holiday',
                      note: holidayNoteInput.trim() || 'Hari libur',
                      patch: null,
                    });
                    setHolidayNoteInput('');
                    addToast({
                      message: `${formatIndonesianShortDate(holidayDateInput)} ditandai sebagai hari libur.`,
                      tone: 'success',
                    });
                  }}
                >
                  <CalendarOff className="w-4 h-4" aria-hidden="true" />
                  <span>Tandai libur</span>
                </Button>
              </div>
            </div>
          </div>

          {overrides.length === 0 ? (
            <EmptyState
              title="Belum ada hari libur atau penyesuaian khusus"
              description="Jika ada hari tertentu yang berbeda dari template atau ingin diliburkan, daftarnya akan muncul di sini."
            />
          ) : (
            <div className="rounded-card border border-border bg-surface divide-y divide-border overflow-hidden">
              {[...overrides]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((ov) => (
                  <div
                    key={ov.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-text-primary">
                        {formatIndonesianFullDate(ov.date)}
                      </p>
                      <p className="text-xs text-text-secondary">
                        {ov.kind === 'holiday' ? 'Hari libur' : 'Penyesuaian slot'}
                        {ov.note ? ` · ${ov.note}` : ''}
                      </p>
                    </div>
                    <Button
                      variant="tertiary"
                      size="sm"
                      onClick={async () => {
                        await clearDayOverride(ov.date);
                        addToast({
                          message: 'Pengecualian dihapus.',
                          tone: 'neutral',
                        });
                      }}
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      <span>Hapus</span>
                    </Button>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {/* MODAL: TEMPLATE EDITOR */}
      <ModalSheet
        open={tplModalOpen}
        onClose={() => setTplModalOpen(false)}
        title={editingTemplateId ? 'Ubah template hari' : 'Buat template hari'}
        description="Susun slot berurutan dengan format jam 24 jam."
        maxWidthClass="sm:max-w-2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="tpl-name-input"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Nama template <span className="text-danger">*</span>
              </label>
              <input
                id="tpl-name-input"
                type="text"
                value={tplName}
                onChange={(e) => {
                  setTplError(null);
                  setTplName(e.target.value);
                }}
                placeholder="Contoh: Rutinitas Belajar JLPT N3"
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="tpl-effective-input"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Berlaku mulai tanggal
              </label>
              <input
                id="tpl-effective-input"
                type="date"
                value={tplEffectiveFrom}
                onChange={(e) => setTplEffectiveFrom(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
              />
            </div>
          </div>

          {editingTemplateId && (
            <p className="text-xs text-text-secondary bg-muted rounded-control px-3 py-2 border border-border">
              Perubahan template hanya berlaku mulai tanggal di atas ke depan. Tanggal sebelum itu dan catatan evaluasi lama tetap utuh.
            </p>
          )}

          {editorConflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-control border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning space-y-1"
            >
              {editorConflicts.map((c, idx) => (
                <p key={idx}>{c.message}</p>
              ))}
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                Daftar slot ({editorSlots.length})
              </h3>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const last = editorSlots[editorSlots.length - 1];
                  const nextStart = last
                    ? formatSlotEndTime(last.start_time, last.duration_minutes)
                    : '09:00';
                  setEditorSlots((prev) => [
                    ...prev,
                    {
                      localKey: crypto.randomUUID(),
                      start_time: nextStart === '24:00' ? '20:00' : nextStart,
                      duration_minutes: 60,
                      title: '',
                      category_id: categories[0]?.id ?? null,
                      color: null,
                      icon: null,
                    },
                  ]);
                }}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Tambah slot</span>
              </Button>
            </div>

            {editorSlots.map((slot, index) => (
              <div
                key={slot.localKey}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIndex === null || dragIndex === index) return;
                  setEditorSlots((prev) => {
                    const next = [...prev];
                    const [moved] = next.splice(dragIndex, 1);
                    next.splice(index, 0, moved);
                    return next;
                  });
                  setDragIndex(null);
                }}
                className="rounded-card border border-border bg-surface p-3 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="text-text-muted cursor-grab hidden sm:inline-flex"
                    aria-hidden="true"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <input
                    type="text"
                    value={slot.title}
                    onChange={(e) =>
                      setEditorSlots((prev) =>
                        prev.map((item) =>
                          item.localKey === slot.localKey
                            ? { ...item, title: e.target.value }
                            : item
                        )
                      )
                    }
                    placeholder="Contoh: Bunpou 文法 / Istirahat"
                    aria-label={`Judul slot ${index + 1}`}
                    className="flex-1 min-h-[42px] px-3 rounded-control bg-muted border border-border text-sm"
                  />
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => moveSlot(index, -1)}
                      disabled={index === 0}
                      aria-label="Naikkan urutan slot"
                      className="min-h-[38px] min-w-[34px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary disabled:opacity-30"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSlot(index, 1)}
                      disabled={index === editorSlots.length - 1}
                      aria-label="Turunkan urutan slot"
                      className="min-h-[38px] min-w-[34px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary disabled:opacity-30"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditorSlots((prev) =>
                          prev.filter((item) => item.localKey !== slot.localKey)
                        )
                      }
                      aria-label="Hapus slot"
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-danger hover:bg-danger-soft"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Jam mulai
                    </label>
                    <input
                      type="time"
                      value={slot.start_time}
                      onChange={(e) =>
                        setEditorSlots((prev) =>
                          prev.map((item) =>
                            item.localKey === slot.localKey
                              ? { ...item, start_time: e.target.value }
                              : item
                          )
                        )
                      }
                      className="w-full min-h-[40px] px-2.5 rounded-control bg-muted border border-border font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Durasi (menit)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={720}
                      step={5}
                      value={slot.duration_minutes}
                      onChange={(e) =>
                        setEditorSlots((prev) =>
                          prev.map((item) =>
                            item.localKey === slot.localKey
                              ? {
                                  ...item,
                                  duration_minutes: Math.max(
                                    5,
                                    Number(e.target.value) || 30
                                  ),
                                }
                              : item
                          )
                        )
                      }
                      className="w-full min-h-[40px] px-2.5 rounded-control bg-muted border border-border font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Kategori
                    </label>
                    <select
                      value={slot.category_id ?? ''}
                      onChange={(e) =>
                        setEditorSlots((prev) =>
                          prev.map((item) =>
                            item.localKey === slot.localKey
                              ? { ...item, category_id: e.target.value || null }
                              : item
                          )
                        )
                      }
                      className="w-full min-h-[40px] px-2 rounded-control bg-muted border border-border text-xs sm:text-sm"
                    >
                      <option value="">Tanpa kategori</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Warna aksen
                    </label>
                    <select
                      value={slot.color ?? ''}
                      onChange={(e) =>
                        setEditorSlots((prev) =>
                          prev.map((item) =>
                            item.localKey === slot.localKey
                              ? {
                                  ...item,
                                  color: (e.target.value || null) as CategoryColorKey | null,
                                }
                              : item
                          )
                        )
                      }
                      className="w-full min-h-[40px] px-2 rounded-control bg-muted border border-border text-xs sm:text-sm"
                    >
                      <option value="">Ikuti kategori</option>
                      {Object.entries(CATEGORY_COLOR_META).map(([key, meta]) => (
                        <option key={key} value={key}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {airdrops.length > 0 && (
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Tautkan link Airdrop (opsional)
                    </label>
                    <select
                      value={slot.airdrop_id ?? ''}
                      onChange={(e) =>
                        setEditorSlots((prev) =>
                          prev.map((item) =>
                            item.localKey === slot.localKey
                              ? { ...item, airdrop_id: e.target.value || null }
                              : item
                          )
                        )
                      }
                      className="w-full min-h-[38px] px-2.5 rounded-control bg-muted border border-border text-xs sm:text-sm"
                    >
                      <option value="">Tidak ditautkan</option>
                      {airdrops.map((ad) => (
                        <option key={ad.id} value={ad.id}>
                          {ad.name} ({ad.kind})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>

          {tplError && (
            <p role="alert" className="text-xs text-danger">
              {tplError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button variant="secondary" onClick={() => setTplModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => void handleSaveTemplate()}>
              Simpan template
            </Button>
          </div>
        </div>
      </ModalSheet>

      {/* MODAL: SCHEDULE PLAN */}
      <ModalSheet
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={editingPlanId ? 'Ubah rencana jadwal' : 'Terapkan rencana baru'}
        description="Satu template diterapkan ke seluruh rentang tanggal tanpa menduplikasi data."
        maxWidthClass="sm:max-w-xl"
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="plan-name-input"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Nama rencana <span className="text-danger">*</span>
            </label>
            <input
              id="plan-name-input"
              type="text"
              value={planName}
              onChange={(e) => {
                setPlanError(null);
                setPlanName(e.target.value);
              }}
              placeholder="Contoh: Persiapan JLPT N3 (60 Hari)"
              className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="plan-tpl-select"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Template utama
            </label>
            <select
              id="plan-tpl-select"
              value={planDefaultTplId}
              onChange={(e) => setPlanDefaultTplId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="plan-start-input"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Tanggal mulai
              </label>
              <input
                id="plan-start-input"
                type="date"
                value={planStartDate}
                onChange={(e) => {
                  const s = e.target.value;
                  setPlanStartDate(s);
                  if (s && planDurationDays > 0) {
                    setPlanEndDate(addLocalDays(s, planDurationDays - 1));
                  }
                }}
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="plan-days-input"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Jumlah hari
              </label>
              <input
                id="plan-days-input"
                type="number"
                min={1}
                max={366}
                value={planDurationDays}
                onChange={(e) => {
                  const days = Math.max(1, Number(e.target.value) || 1);
                  setPlanDurationDays(days);
                  if (planStartDate) {
                    setPlanEndDate(addLocalDays(planStartDate, days - 1));
                  }
                }}
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border font-mono text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="plan-end-input"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Tanggal selesai
              </label>
              <input
                id="plan-end-input"
                type="date"
                value={planEndDate}
                onChange={(e) => {
                  const end = e.target.value;
                  setPlanEndDate(end);
                  if (planStartDate && end >= planStartDate) {
                    setPlanDurationDays(diffDaysInclusive(planStartDate, end));
                  }
                }}
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
              />
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowWeekdayOverrides((v) => !v)}
              className="text-xs font-medium text-primary-hover hover:underline"
            >
              {showWeekdayOverrides
                ? 'Sembunyikan pengaturan per hari dalam seminggu'
                : '+ Atur template berbeda untuk hari tertentu (misal Sabtu–Minggu)'}
            </button>

            {showWeekdayOverrides && (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-card border border-border bg-muted p-3">
                {WEEKDAY_ORDER_MON_FIRST.map((wk) => (
                  <div key={wk} className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`wk-${wk}`}
                      className="text-xs font-medium text-text-secondary w-16"
                    >
                      {WEEKDAY_LABELS_ID[wk]}
                    </label>
                    <select
                      id={`wk-${wk}`}
                      value={weekdayTplIds[wk] ?? ''}
                      onChange={(e) =>
                        setWeekdayTplIds((prev) => ({
                          ...prev,
                          [wk]: e.target.value,
                        }))
                      }
                      className="flex-1 min-h-[38px] px-2 rounded-control bg-surface border border-border text-xs"
                    >
                      <option value="">Ikuti template utama</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          {planStartDate && planEndDate >= planStartDate && (
            <div className="rounded-control border border-border bg-muted/60 px-3.5 py-2.5 text-xs text-text-secondary">
              Ringkasan: Template{' '}
              <strong className="text-text-primary">
                {templateMap.get(planDefaultTplId)?.name ?? '-'}
              </strong>{' '}
              berlaku selama{' '}
              <strong className="text-text-primary">
                {diffDaysInclusive(planStartDate, planEndDate)} hari
              </strong>{' '}
              ({formatIndonesianShortDate(planStartDate)} –{' '}
              {formatIndonesianShortDate(planEndDate)}).
            </div>
          )}

          {planOverlapWarnings.length > 0 && (
            <div
              role="alert"
              className="rounded-control border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-medium">Peringatan bentrok antar rencana:</p>
                {planOverlapWarnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {planError && (
            <p role="alert" className="text-xs text-danger">
              {planError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button variant="secondary" onClick={() => setPlanModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => void handleSavePlan()}>Terapkan jadwal</Button>
          </div>
        </div>
      </ModalSheet>

      {overrideModalDate && overrideModalResolved && (
        <DayOverrideModal
          open={true}
          onClose={() => setOverrideModalDate(null)}
          date={overrideModalDate}
          resolved={overrideModalResolved}
          existingOverride={
            overrides.find((o) => o.date === overrideModalDate) ?? null
          }
          categories={categories}
        />
      )}
    </div>
  );
}
