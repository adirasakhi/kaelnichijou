import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarOff,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  ExternalLink,
  MinusCircle,
  Rocket,
  Save,
} from 'lucide-react';
import { db } from '@/db/database';
import {
  saveDayEvaluation,
  saveEvalDraft,
  type SaveEvaluationEntryInput,
} from '@/db/repositories';
import {
  addLocalDays,
  formatDurationIndonesian,
  formatIndonesianFullDate,
  formatIndonesianShortDate,
  subLocalDays,
  toLocalDateString,
} from '@/domain/dateUtils';
import { resolveDaySchedule } from '@/domain/scheduleEngine';
import { computeDaySummary, type DaySummary } from '@/domain/statsEngine';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import { CATEGORY_COLOR_META } from '@/ui/components/CategoryIcon';
import { EmptyState } from '@/ui/components/EmptyState';
import { JapaneseText } from '@/ui/components/JapaneseText';
import type { EvaluationDraftEntry, SlotEvalStatus } from '@/types/models';
import { cn } from '@/utils/cn';

export function EvaluasiPage() {
  const { date: paramDate } = useParams<{ date?: string }>();
  const navigate = useNavigate();
  const addToast = useAppStore((s) => s.addToast);

  const todayStr = toLocalDateString();
  const minAllowedDate = subLocalDays(todayStr, 14);
  const activeDate =
    paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate) ? paramDate : todayStr;

  const isPastDate = activeDate < todayStr;
  const isOutOfWindow = activeDate < minAllowedDate || activeDate > todayStr;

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
  const dateLogs = useLiveQuery(
    () =>
      db.slotLogs
        .where('date')
        .equals(activeDate)
        .filter((l) => l.deleted_at === null)
        .toArray(),
    [activeDate],
    []
  );
  const savedDraft = useLiveQuery(
    () => db.evalDrafts.get(activeDate),
    [activeDate]
  );
  const airdrops = useLiveQuery(
    () => db.airdrops.filter((a) => a.deleted_at === null).toArray(),
    [],
    []
  );

  const resolved = useMemo(
    () =>
      resolveDaySchedule({
        date: activeDate,
        plans,
        versions,
        templateSlots,
        overrides,
        logs: dateLogs,
        categories,
        airdrops,
      }),
    [activeDate, plans, versions, templateSlots, overrides, dateLogs, categories, airdrops]
  );

  const [entries, setEntries] = useState<Record<string, EvaluationDraftEntry>>({});
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [savedSummary, setSavedSummary] = useState<DaySummary | null>(null);
  const initializedDateRef = useRef<string>('');

  // Reset form state when date changes or initial DB data arrives
  useEffect(() => {
    if (resolved.slots.length === 0 && dateLogs.length === 0) {
      if (initializedDateRef.current !== activeDate) {
        setEntries({});
        setSavedSummary(null);
      }
      return;
    }

    // Hydrate once per activeDate change (or when logs/draft first load for that date)
    const sig = `${activeDate}:${resolved.slots.length}:${dateLogs.length}:${savedDraft ? 'd' : 'n'}`;
    if (initializedDateRef.current === sig) return;
    initializedDateRef.current = sig;

    const initial: Record<string, EvaluationDraftEntry> = {};
    const expanded: Record<string, boolean> = {};

    for (const slot of resolved.slots) {
      const draftEntry = savedDraft?.entries?.[slot.slot_id];
      const existingLog = slot.log;

      const status = draftEntry?.status ?? existingLog?.status ?? null;
      const notes = draftEntry?.notes ?? existingLog?.notes ?? '';
      const actualDuration =
        draftEntry?.actual_duration_minutes ??
        existingLog?.actual_duration_minutes ??
        null;

      initial[slot.slot_id] = {
        slot_id: slot.slot_id,
        status,
        notes,
        actual_duration_minutes: actualDuration,
      };
      if (notes.trim().length > 0 || actualDuration !== null) {
        expanded[slot.slot_id] = true;
      }
    }

    setEntries(initial);
    setExpandedNotes(expanded);
    setSavedSummary(null);
  }, [activeDate, resolved.slots, dateLogs, savedDraft]);

  // Autosave draft locally as the user taps or types
  const updateEntry = (
    slotId: string,
    patch: Partial<EvaluationDraftEntry>
  ) => {
    setEntries((prev) => {
      const current = prev[slotId] ?? {
        slot_id: slotId,
        status: null,
        notes: '',
        actual_duration_minutes: null,
      };
      const next = {
        ...prev,
        [slotId]: { ...current, ...patch },
      };
      void saveEvalDraft(activeDate, next);
      return next;
    });
  };

  const reviewedCount = resolved.slots.filter(
    (s) => entries[s.slot_id]?.status !== null && entries[s.slot_id]?.status !== undefined
  ).length;

  const canGoPrev = activeDate > minAllowedDate;
  const canGoNext = activeDate < todayStr;

  const handleSaveEvaluation = async () => {
    if (resolved.slots.length === 0) return;

    const unreviewed = resolved.slots.filter((s) => !entries[s.slot_id]?.status);
    if (unreviewed.length > 0) {
      addToast({
        message: `Masih ada ${unreviewed.length} slot yang belum dipilih statusnya.`,
        tone: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      const payload: SaveEvaluationEntryInput[] = resolved.slots.map((slot) => {
        const entry = entries[slot.slot_id];
        return {
          slot_id: slot.slot_id,
          plan_id: slot.plan_id,
          airdrop_id: slot.airdrop_id,
          snapshot_title: slot.title,
          snapshot_start_time: slot.start_time,
          snapshot_duration_minutes: slot.duration_minutes,
          snapshot_category_id: slot.category_id,
          snapshot_counts_toward_stats: slot.counts_toward_stats,
          status: entry.status!,
          notes: entry.notes,
          actual_duration_minutes: entry.actual_duration_minutes,
        };
      });

      await saveDayEvaluation(activeDate, payload);

      // Request persistent storage silently after meaningful user data is saved
      if (navigator.storage && 'persist' in navigator.storage) {
        void navigator.storage.persist().catch(() => undefined);
      }

      const freshLogs = await db.slotLogs
        .where('date')
        .equals(activeDate)
        .filter((l) => l.deleted_at === null)
        .toArray();
      const summary = computeDaySummary(resolved, freshLogs);
      setSavedSummary(summary);
      addToast({
        message: 'Evaluasi hari ini sudah tersimpan.',
        tone: 'success',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header & Date Navigator */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-text-primary">
              Evaluasi hari ini
            </h1>
            <p className="text-sm text-text-secondary">
              Catat realisasi kegiatan dengan cepat. Draft tersimpan otomatis saat kamu mengetik.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={!canGoPrev}
              aria-label="Hari sebelumnya"
              onClick={() => navigate(`/evaluasi/${addLocalDays(activeDate, -1)}`)}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <input
              type="date"
              value={activeDate}
              min={minAllowedDate}
              max={todayStr}
              aria-label="Pilih tanggal evaluasi"
              onChange={(e) => {
                if (e.target.value) navigate(`/evaluasi/${e.target.value}`);
              }}
              className="min-h-[38px] px-2.5 rounded-control bg-surface border border-border text-sm"
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={!canGoNext}
              aria-label="Hari berikutnya"
              onClick={() => navigate(`/evaluasi/${addLocalDays(activeDate, 1)}`)}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-text-primary">
              {formatIndonesianFullDate(activeDate)}
            </span>
            {isPastDate && !isOutOfWindow && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-info-soft text-info border border-info/30">
                Isi susulan
              </span>
            )}
          </div>
          {resolved.slots.length > 0 && (
            <span className="text-xs font-mono text-text-secondary tabular-nums">
              {reviewedCount} dari {resolved.slots.length} slot ditinjau
            </span>
          )}
        </div>
      </header>

      {isOutOfWindow ? (
        <EmptyState
          title="Tanggal di luar rentang evaluasi"
          description={`Isi evaluasi susulan didukung hingga 14 hari ke belakang (${formatIndonesianShortDate(minAllowedDate)} – hari ini).`}
          action={
            <Button onClick={() => navigate(`/evaluasi/${todayStr}`)}>
              Kembali ke hari ini
            </Button>
          }
        />
      ) : resolved.isHoliday ? (
        <EmptyState
          icon={<CalendarOff className="w-5 h-5" />}
          title="Tanggal ini adalah hari libur"
          description="Hari libur tidak memerlukan evaluasi dan tidak memutus streak."
          action={
            <Link
              to="/jadwal"
              className="text-sm font-medium text-primary-hover hover:underline"
            >
              Kelola hari libur di Jadwal
            </Link>
          }
        />
      ) : resolved.slots.length === 0 ? (
        <EmptyState
          title="Belum ada slot jadwal pada tanggal ini"
          description="Buat template dan terapkan rencana jadwal terlebih dahulu untuk mengevaluasi slot harianmu."
          action={
            <Link
              to="/jadwal"
              className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-control bg-primary-btn text-primary-fg hover:bg-primary-btn-hover text-sm font-medium"
            >
              Buka Jadwal
            </Link>
          }
        />
      ) : (
        <>
          {/* Ordered Slot Evaluation Cards (Thumb-friendly lower status buttons) */}
          <div className="space-y-3.5">
            {resolved.slots.map((slot) => {
              const entry = entries[slot.slot_id] ?? {
                slot_id: slot.slot_id,
                status: null,
                notes: '',
                actual_duration_minutes: null,
              };
              const isExpanded = Boolean(expandedNotes[slot.slot_id]);
              const colorMeta = CATEGORY_COLOR_META[slot.color];

              return (
                <article
                  key={slot.slot_id}
                  className={cn(
                    'rounded-card border bg-surface p-4 space-y-3.5 border-l-4 transition-colors',
                    colorMeta.borderClass,
                    entry.status ? 'border-border' : 'border-border/80'
                  )}
                >
                  {/* Top Info: Snapshot title & planned time */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs sm:text-sm text-neon-cyan tabular-nums">
                          {slot.start_time} – {slot.end_time}
                        </span>
                        <span className="text-xs text-text-muted tabular-nums">
                          ({formatDurationIndonesian(slot.duration_minutes)})
                        </span>
                        {!slot.counts_toward_stats && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-text-secondary border border-border">
                            Istirahat (tidak dihitung)
                          </span>
                        )}
                      </div>
                      <h2 className="text-base sm:text-lg font-semibold text-text-primary">
                        <JapaneseText text={slot.title} />
                      </h2>
                      {slot.airdrop_url && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-info-soft text-neon-cyan border border-neon-cyan/30">
                            <Rocket className="w-3 h-3" aria-hidden="true" />
                            <span>{slot.airdrop_kind || 'Airdrop'}</span>
                          </span>
                          <a
                            href={slot.airdrop_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary-hover hover:underline"
                          >
                            <span>Buka link airdrop</span>
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedNotes((prev) => ({
                          ...prev,
                          [slot.slot_id]: !prev[slot.slot_id],
                        }))
                      }
                      aria-expanded={isExpanded}
                      className="min-h-[36px] px-2.5 rounded-control text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-muted inline-flex items-center gap-1"
                    >
                      <span>{isExpanded ? 'Tutup catatan' : 'Catatan / durasi'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Expandable optional note & actual duration */}
                  {isExpanded && (
                    <div className="space-y-2.5 pt-1 border-t border-border/70">
                      <div>
                        <label
                          htmlFor={`note-${slot.slot_id}`}
                          className="block text-xs font-medium text-text-secondary mb-1"
                        >
                          Catatan realisasi (opsional)
                        </label>
                        <textarea
                          id={`note-${slot.slot_id}`}
                          rows={2}
                          value={entry.notes}
                          onChange={(e) =>
                            updateEntry(slot.slot_id, { notes: e.target.value })
                          }
                          placeholder="Contoh: Bahas ～ている dan ～てある, latihan 20 soal"
                          className="w-full px-3 py-2 rounded-control bg-muted border border-border text-sm text-text-primary placeholder:text-text-muted"
                        />
                      </div>

                      <div className="flex items-center gap-3">
                        <label
                          htmlFor={`dur-${slot.slot_id}`}
                          className="text-xs text-text-secondary"
                        >
                          Durasi aktual (menit, opsional):
                        </label>
                        <input
                          id={`dur-${slot.slot_id}`}
                          type="number"
                          min={0}
                          max={720}
                          value={entry.actual_duration_minutes ?? ''}
                          onChange={(e) =>
                            updateEntry(slot.slot_id, {
                              actual_duration_minutes: e.target.value
                                ? Math.max(0, Number(e.target.value))
                                : null,
                            })
                          }
                          placeholder={String(slot.duration_minutes)}
                          className="w-24 min-h-[38px] px-2.5 rounded-control bg-muted border border-border font-mono text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {/* Lower thumb-friendly 1-tap 3-choice status buttons */}
                  <div
                    role="group"
                    aria-label={`Status untuk ${slot.title}`}
                    className="grid grid-cols-3 gap-2 pt-1"
                  >
                    {(
                      [
                        {
                          key: 'done',
                          label: 'Selesai',
                          icon: CheckCircle2,
                          activeClass:
                            'bg-success-soft text-success border-success/60',
                        },
                        {
                          key: 'partial',
                          label: 'Sebagian',
                          icon: Clock,
                          activeClass:
                            'bg-warning-soft text-warning border-warning/60',
                        },
                        {
                          key: 'skipped',
                          label: 'Dilewati',
                          icon: MinusCircle,
                          activeClass:
                            'bg-raised text-text-primary border-text-muted',
                        },
                      ] as Array<{
                        key: SlotEvalStatus;
                        label: string;
                        icon: typeof CheckCircle2;
                        activeClass: string;
                      }>
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const selected = entry.status === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            updateEntry(slot.slot_id, { status: opt.key })
                          }
                          className={cn(
                            'min-h-[46px] px-2 py-2 rounded-control border text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors',
                            selected
                              ? opt.activeClass
                              : 'bg-muted border-border text-text-secondary hover:text-text-primary'
                          )}
                        >
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Save Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <p className="text-xs text-text-secondary">
              Judul & jam slot disimpan sebagai snapshot agar riwayat tetap utuh jika template diubah nanti.
            </p>
            <Button
              size="lg"
              onClick={() => void handleSaveEvaluation()}
              disabled={saving}
              className="w-full sm:w-auto"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Menyimpan…' : 'Simpan evaluasi'}</span>
            </Button>
          </div>

          {/* Neutral Daily Summary After Saving */}
          {savedSummary && (
            <section
              aria-label="Ringkasan evaluasi tersimpan"
              className="rounded-card border border-success/40 bg-surface p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-text-primary">
                  Ringkasan hari ini
                </h2>
                {savedSummary.completionPercent !== null && (
                  <span className="text-2xl font-bold font-mono tabular-nums text-success">
                    {savedSummary.completionPercent}%
                  </span>
                )}
              </div>
              <p className="text-sm text-text-secondary">
                {savedSummary.feedbackMessage}
              </p>
              <div className="flex flex-wrap gap-3 text-xs text-text-secondary tabular-nums">
                <span>Selesai: {savedSummary.doneCount}</span>
                <span>Sebagian: {savedSummary.partialCount}</span>
                <span>Dilewati: {savedSummary.skippedCount}</span>
                {savedSummary.restCount > 0 && (
                  <span>Istirahat: {savedSummary.restCount}</span>
                )}
              </div>
              <div className="pt-1">
                <Link
                  to="/statistik"
                  className="text-sm font-medium text-primary-hover hover:underline"
                >
                  Lihat tren & statistik lengkap →
                </Link>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
