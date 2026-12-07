import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  CalendarDays,
  CalendarOff,
  Check,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Plus,
  Rocket,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { db } from '@/db/database';
import { toggleTaskComplete, updateLocalMeta } from '@/db/repositories';
import {
  formatDurationIndonesian,
  formatIndonesianFullDate,
  formatIndonesianShortDate,
  getTimeGreeting,
  parseTimeToMinutes,
  toLocalDateString,
} from '@/domain/dateUtils';
import {
  getNextUpcomingSlot,
  resolveDaySchedule,
} from '@/domain/scheduleEngine';
import { computeDaySummary } from '@/domain/statsEngine';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import { CATEGORY_COLOR_META, CategoryIcon } from '@/ui/components/CategoryIcon';
import { DayOverrideModal } from '@/ui/components/DayOverrideModal';
import { EmptyState } from '@/ui/components/EmptyState';
import { JapaneseText } from '@/ui/components/JapaneseText';
import { EvalStatusBadge } from '@/ui/components/StatusBadge';
import { cn } from '@/utils/cn';

const PRIORITY_LABEL: Record<string, string> = {
  high: 'Tinggi',
  medium: 'Sedang',
  low: 'Rendah',
};

export function HariIniPage() {
  const openNewTaskModal = useAppStore((s) => s.openNewTaskModal);
  const addToast = useAppStore((s) => s.addToast);
  const deferredInstallPrompt = useAppStore((s) => s.deferredInstallPrompt);
  const setDeferredInstallPrompt = useAppStore((s) => s.setDeferredInstallPrompt);

  const [now, setNow] = useState(() => new Date());
  const [overrideOpen, setOverrideOpen] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const todayStr = toLocalDateString(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const categories = useLiveQuery(
    () => db.categories.filter((c) => c.deleted_at === null).toArray(),
    [],
    []
  );
  const plans = useLiveQuery(
    () => db.schedulePlans.filter((p) => p.deleted_at === null).toArray(),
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
  const overrides = useLiveQuery(
    () => db.dayOverrides.filter((o) => o.deleted_at === null).toArray(),
    [],
    []
  );
  const todayLogs = useLiveQuery(
    () =>
      db.slotLogs
        .where('date')
        .equals(todayStr)
        .filter((l) => l.deleted_at === null)
        .toArray(),
    [todayStr],
    []
  );
  const tasks = useLiveQuery(
    () => db.tasks.filter((t) => t.deleted_at === null && !t.completed).toArray(),
    [],
    []
  );
  const airdrops = useLiveQuery(
    () => db.airdrops.filter((a) => a.deleted_at === null).toArray(),
    [],
    []
  );
  const localMeta = useLiveQuery(() => db.localMeta.get('singleton'), []);

  const resolved = useMemo(
    () =>
      resolveDaySchedule({
        date: todayStr,
        plans,
        versions,
        templateSlots,
        overrides,
        logs: todayLogs,
        categories,
        airdrops,
      }),
    [todayStr, plans, versions, templateSlots, overrides, todayLogs, categories, airdrops]
  );

  const summary = useMemo(
    () => computeDaySummary(resolved, todayLogs),
    [resolved, todayLogs]
  );

  const nextSlotInfo = useMemo(
    () => (resolved.isHoliday ? null : getNextUpcomingSlot(resolved.slots, nowMinutes)),
    [resolved, nowMinutes]
  );

  const todayOverride = useMemo(
    () => overrides.find((o) => o.date === todayStr) ?? null,
    [overrides, todayStr]
  );

  const dueTasks = useMemo(() => {
    return [...tasks]
      .filter((t) => t.due_date !== null && t.due_date <= todayStr)
      .sort((a, b) => {
        const prioRank = { high: 0, medium: 1, low: 2 };
        if (prioRank[a.priority] !== prioRank[b.priority]) {
          return prioRank[a.priority] - prioRank[b.priority];
        }
        return (a.due_date ?? '').localeCompare(b.due_date ?? '');
      });
  }, [tasks, todayStr]);

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const isStandalone =
    typeof window !== 'undefined' &&
    window.matchMedia('(display-mode: standalone)').matches;

  const showInstallSuggestion =
    Boolean(localMeta?.first_evaluation_saved) &&
    !localMeta?.install_banner_dismissed &&
    !isStandalone &&
    Boolean(deferredInstallPrompt);

  const handleToggleTask = async (taskId: string, title: string) => {
    await toggleTaskComplete(taskId, true);
    addToast({
      message: `Tugas "${title}" selesai.`,
      tone: 'success',
      actionLabel: 'Batalkan',
      onAction: async () => {
        await toggleTaskComplete(taskId, false);
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Header: Greeting, Full Local Date, and Evaluation Entry Point */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs sm:text-sm font-medium text-neon-cyan uppercase tracking-wide">
            {formatIndonesianFullDate(todayStr)}
          </p>
          <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-text-primary mt-0.5">
            {getTimeGreeting(now)}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setOverrideOpen(true)}
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>Sesuaikan hari ini</span>
          </Button>
          <Link
            to={`/evaluasi/${todayStr}`}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-control bg-primary-btn text-primary-fg hover:bg-primary-btn-hover text-sm font-medium transition-colors"
          >
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
            <span>Evaluasi hari ini</span>
          </Link>
        </div>
      </header>

      {/* Dismissible PWA install suggestion ONLY after first evaluation */}
      {showInstallSuggestion && (
        <section
          aria-label="Saran pasang aplikasi"
          className="rounded-card border border-primary/40 bg-primary-soft/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-text-primary">
              Pasang KaelNichijou di perangkatmu
            </p>
            <p className="text-xs text-text-secondary">
              Buka lebih cepat seperti aplikasi terpasang dan tetap bisa diakses offline.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              onClick={async () => {
                if (!deferredInstallPrompt) return;
                await deferredInstallPrompt.prompt();
                await deferredInstallPrompt.userChoice;
                setDeferredInstallPrompt(null);
                await updateLocalMeta({ install_banner_dismissed: true });
              }}
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Pasang aplikasi</span>
            </Button>
            <button
              type="button"
              onClick={() => void updateLocalMeta({ install_banner_dismissed: true })}
              aria-label="Tutup saran pasang aplikasi"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Daily Progress Summary (only when real schedule/evaluation data exists) */}
      {(summary.state === 'evaluated' ||
        (summary.state === 'not_evaluated' && resolved.slots.length > 0)) && (
        <section
          aria-label="Ringkasan progres hari ini"
          className="rounded-card border border-border bg-surface p-4 sm:p-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                {summary.state === 'evaluated'
                  ? 'Ringkasan evaluasi hari ini'
                  : 'Jadwal hari ini belum dievaluasi'}
              </p>
              <p className="text-sm text-text-primary mt-0.5">
                {summary.state === 'evaluated'
                  ? `${summary.doneCount} selesai, ${summary.partialCount} sebagian, ${summary.skippedCount} dilewati dari ${summary.totalEligibleSlots} slot terhitung.`
                  : `${summary.totalEligibleSlots} slot terjadwal menunggu evaluasi malam nanti.`}
              </p>
            </div>
            {summary.completionPercent !== null && (
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-2xl font-bold font-mono tabular-nums text-text-primary">
                  {summary.completionPercent}%
                </span>
              </div>
            )}
          </div>
          {summary.completionPercent !== null && (
            <div className="mt-3 h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${summary.completionPercent}%` }}
              />
            </div>
          )}
        </section>
      )}

      {/* Main Responsive 2-Column Desktop / Stacked Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Column: Next Slot + Chronological Schedule Timeline */}
        <section
          aria-label="Jadwal harian"
          className="lg:col-span-7 xl:col-span-8 space-y-4"
        >
          {nextSlotInfo && (
            <div className="rounded-card border border-primary/40 bg-surface p-4 sm:p-5 shadow-[0_0_24px_-12px_rgba(139,92,246,0.45)]">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-neon-cyan">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {nextSlotInfo.kind === 'ongoing'
                    ? 'Sedang berlangsung'
                    : 'Slot berikutnya'}
                </span>
                <span className="text-xs text-text-secondary font-mono tabular-nums">
                  {nextSlotInfo.kind === 'ongoing'
                    ? `Sisa ${formatDurationIndonesian(nextSlotInfo.minutesUntilOrRemaining)}`
                    : `Mulai dalam ${formatDurationIndonesian(nextSlotInfo.minutesUntilOrRemaining)}`}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold text-text-primary">
                  <JapaneseText text={nextSlotInfo.slot.title} />
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm text-text-secondary tabular-nums">
                    {nextSlotInfo.slot.start_time} – {nextSlotInfo.slot.end_time} (
                    {formatDurationIndonesian(nextSlotInfo.slot.duration_minutes)})
                  </span>
                  {nextSlotInfo.slot.airdrop_url && (
                    <a
                      href={nextSlotInfo.slot.airdrop_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-2.5 rounded-control bg-primary-soft text-primary-hover border border-primary/30 hover:bg-primary/20 text-xs font-medium inline-flex items-center gap-1"
                    >
                      <span>Buka link</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {resolved.conflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-card border border-warning/40 bg-warning-soft px-4 py-3 flex items-start gap-2.5 text-sm text-warning"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-medium">Terdapat jadwal yang bentrok hari ini</p>
                <p className="text-xs opacity-90">{resolved.conflicts[0].message}</p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-text-primary">
              Jadwal harian
            </h2>
            {resolved.hasCustomOverride && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-info-soft text-info border border-info/30">
                Disesuaikan khusus hari ini
              </span>
            )}
          </div>

          {resolved.isHoliday ? (
            <EmptyState
              icon={<CalendarOff className="w-5 h-5" />}
              title="Hari ini ditandai sebagai hari libur"
              description={
                resolved.holidayNote
                  ? `${resolved.holidayNote}. Slot hari ini tidak dihitung dan tidak memutus streak.`
                  : 'Slot hari ini tidak dihitung dan tidak memutus streak.'
              }
              action={
                <Button variant="secondary" onClick={() => setOverrideOpen(true)}>
                  Ubah pengaturan hari ini
                </Button>
              }
            />
          ) : resolved.slots.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="w-5 h-5" />}
              title="Belum ada jadwal untuk hari ini"
              description="Buat template kegiatan dan terapkan rencana jadwal (misalnya 60 hari) agar slot harian tampil otomatis di sini."
              action={
                <Link
                  to="/jadwal"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-control bg-primary-btn text-primary-fg hover:bg-primary-btn-hover text-sm font-medium"
                >
                  <CalendarDays className="w-4 h-4" aria-hidden="true" />
                  <span>Buat atau terapkan rencana</span>
                </Link>
              }
            />
          ) : (
            <div className="rounded-card border border-border bg-surface p-4 sm:p-5">
              <ol className="relative space-y-4">
                {resolved.slots.map((slot, index) => {
                  const slotStartMin = parseTimeToMinutes(slot.start_time);
                  const slotEndMin = slotStartMin + slot.duration_minutes;
                  const isCurrent =
                    nowMinutes >= slotStartMin && nowMinutes < slotEndMin;
                  const isNext = nextSlotInfo?.slot.slot_id === slot.slot_id;
                  const colorMeta = CATEGORY_COLOR_META[slot.color];

                  const prevSlot = index > 0 ? resolved.slots[index - 1] : null;
                  const prevEndMin = prevSlot
                    ? parseTimeToMinutes(prevSlot.start_time) + prevSlot.duration_minutes
                    : 0;
                  const showNowLineBefore =
                    !isCurrent &&
                    nowMinutes >= prevEndMin &&
                    nowMinutes < slotStartMin &&
                    index > 0;

                  return (
                    <li key={slot.slot_id} className="relative pl-7">
                      {/* Thin vertical timeline spine */}
                      {index < resolved.slots.length - 1 && (
                        <span
                          aria-hidden="true"
                          className="absolute left-[9px] top-6 bottom-[-20px] w-px bg-border"
                        />
                      )}

                      {/* Live current-time indicator between slots without layout jump */}
                      {showNowLineBefore && (
                        <div
                          aria-hidden="true"
                          className="relative -mt-2 mb-3 flex items-center gap-2"
                        >
                          <span className="w-2 h-2 rounded-full bg-neon-cyan -ml-[22px]" />
                          <span className="h-px flex-1 bg-neon-cyan/60" />
                          <span className="text-[11px] font-mono text-neon-cyan tabular-nums">
                            Sekarang {String(now.getHours()).padStart(2, '0')}:
                            {String(now.getMinutes()).padStart(2, '0')}
                          </span>
                        </div>
                      )}

                      {/* Timeline node marker */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute left-[3px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-surface',
                          isCurrent || isNext ? 'bg-primary ring-4 ring-primary-soft' : colorMeta.dotClass
                        )}
                      />

                      <div
                        className={cn(
                          'rounded-control px-3.5 py-3 transition-colors border',
                          isCurrent || isNext
                            ? 'bg-primary-soft/40 border-primary/40'
                            : 'bg-muted/50 border-border/70'
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs sm:text-sm font-medium text-neon-cyan tabular-nums">
                                {slot.start_time} – {slot.end_time}
                              </span>
                              <span className="text-xs text-text-muted tabular-nums">
                                ({formatDurationIndonesian(slot.duration_minutes)})
                              </span>
                              {!slot.counts_toward_stats && (
                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface text-text-secondary border border-border">
                                  Istirahat
                                </span>
                              )}
                            </div>

                            <p className="text-base font-medium text-text-primary">
                              <JapaneseText text={slot.title} />
                            </p>

                            <div className="flex flex-wrap items-center gap-2">
                              {slot.category_name && (
                                <span className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                                  <CategoryIcon icon={slot.icon} className="w-3.5 h-3.5" />
                                  <span>{slot.category_name}</span>
                                </span>
                              )}
                              {slot.airdrop_id && (
                                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-info-soft text-neon-cyan border border-neon-cyan/30">
                                  <Rocket className="w-3 h-3" aria-hidden="true" />
                                  <span>{slot.airdrop_kind || 'Airdrop'}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {slot.airdrop_url && (
                              <a
                                href={slot.airdrop_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[36px] px-2.5 rounded-control bg-primary-soft text-primary-hover border border-primary/30 hover:bg-primary/20 text-xs font-medium inline-flex items-center gap-1"
                              >
                                <span>Buka link</span>
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            )}
                            {slot.log && (
                              <EvalStatusBadge status={slot.log.status} />
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </section>

        {/* Secondary Panel: Due To-do Tasks */}
        <section
          aria-label="Tugas jatuh tempo hari ini"
          className="lg:col-span-5 xl:col-span-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-text-primary">
              To-do jatuh tempo
            </h2>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openNewTaskModal(todayStr)}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Tambah tugas</span>
            </Button>
          </div>

          {dueTasks.length === 0 ? (
            <EmptyState
              title="Tidak ada tugas jatuh tempo"
              description="Semua tugas dengan batas hari ini sudah beres, atau kamu belum menargetkan tugas untuk hari ini."
              action={
                <Link
                  to="/todo"
                  className="text-sm font-medium text-primary-hover hover:underline"
                >
                  Lihat semua daftar to-do
                </Link>
              }
            />
          ) : (
            <div className="rounded-card border border-border bg-surface divide-y divide-border overflow-hidden">
              {dueTasks.map((task) => {
                const cat = task.category_id ? catMap.get(task.category_id) : undefined;
                const isOverdue = task.due_date !== null && task.due_date < todayStr;
                return (
                  <div
                    key={task.id}
                    className="px-3.5 py-3 flex items-start gap-3 hover-surface transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggleTask(task.id, task.title)}
                      aria-label={`Tandai selesai: ${task.title}`}
                      className="mt-0.5 min-w-[24px] min-h-[24px] w-6 h-6 rounded-md border border-border bg-muted hover:border-primary flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5 text-transparent hover:text-primary-hover" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-medium text-text-primary break-words">
                        <JapaneseText text={task.title} />
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isOverdue && task.due_date && (
                          <span className="text-danger font-medium tabular-nums">
                            Terlewat ({formatIndonesianShortDate(task.due_date)})
                          </span>
                        )}
                        <span className="text-text-secondary">
                          Prioritas {PRIORITY_LABEL[task.priority]}
                        </span>
                        {cat && (
                          <span className="text-text-muted">· {cat.name}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className="px-3.5 py-2.5 bg-muted/40">
                <Link
                  to="/todo"
                  className="text-xs font-medium text-primary-hover hover:underline"
                >
                  Kelola semua tugas di tab To-do →
                </Link>
              </div>
            </div>
          )}
        </section>
      </div>

      <DayOverrideModal
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        date={todayStr}
        resolved={resolved}
        existingOverride={todayOverride}
        categories={categories}
      />
    </div>
  );
}
