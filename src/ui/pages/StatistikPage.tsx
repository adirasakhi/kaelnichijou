import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Flame, Search, Table2 } from 'lucide-react';
import { db } from '@/db/database';
import {
  formatIndonesianShortDate,
  getMonthDateRange,
  getWeekDatesMonToSun,
  toLocalDateString,
} from '@/domain/dateUtils';
import { getPlanProgress } from '@/domain/scheduleEngine';
import {
  computePeriodStats,
  searchNoteHistory,
  type HeatmapCell,
} from '@/domain/statsEngine';
import { EmptyState } from '@/ui/components/EmptyState';
import { JapaneseText } from '@/ui/components/JapaneseText';
import { EvalStatusBadge } from '@/ui/components/StatusBadge';
import { cn } from '@/utils/cn';

function getHeatmapCellStyle(cell: HeatmapCell): string {
  if (cell.state === 'holiday') {
    return 'bg-info-soft/60 border-info/30 text-info';
  }
  if (cell.state === 'no_plan') {
    return 'bg-app border-border/50 text-text-muted opacity-50';
  }
  if (cell.state === 'not_evaluated') {
    return 'bg-muted border-border text-text-secondary border-dashed';
  }
  const pct = cell.completionPercent ?? 0;
  if (pct === 0) return 'bg-surface border-border text-text-secondary';
  if (pct < 40) return 'bg-primary-soft/60 border-primary/30 text-text-primary';
  if (pct < 70) return 'bg-primary-soft border-primary/50 text-text-primary';
  if (pct < 90) return 'bg-primary/50 border-primary text-text-primary';
  return 'bg-success-soft border-success/60 text-success';
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: {
      date: string;
      dayLabel: string;
      completionPercent: number;
      evaluated: boolean;
      state: string;
    };
  }>;
}

function WeeklyChartTooltip({ active, payload }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  let statusText = `${item.completionPercent}% selesai`;
  if (item.state === 'holiday') statusText = 'Hari libur';
  else if (item.state === 'no_plan') statusText = 'Tanpa jadwal';
  else if (!item.evaluated) statusText = 'Belum dievaluasi';

  return (
    <div className="rounded-control border border-border bg-raised px-3 py-2 shadow-lg text-xs">
      <p className="font-semibold text-text-primary">
        {formatIndonesianShortDate(item.date)}
      </p>
      <p className="text-text-secondary mt-0.5 tabular-nums">{statusText}</p>
    </div>
  );
}

export function StatistikPage() {
  const todayStr = toLocalDateString();
  const [periodKey, setPeriodKey] = useState<string>('month');
  const [showTableAlt, setShowTableAlt] = useState(false);
  const [selectedHeatmapCell, setSelectedHeatmapCell] = useState<HeatmapCell | null>(null);
  const [noteQuery, setNoteQuery] = useState('');
  const [noteSlotFilter, setNoteSlotFilter] = useState('');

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
  const settings = useLiveQuery(
    () => db.settings.filter((s) => s.deleted_at === null).first(),
    []
  );

  const streakThreshold = settings?.streak_threshold ?? 70;

  const { startDate, endDate, selectedPlan } = useMemo(() => {
    if (periodKey === 'week') {
      const w = getWeekDatesMonToSun(todayStr);
      return { startDate: w[0], endDate: w[6], selectedPlan: null };
    }
    if (periodKey.startsWith('plan:')) {
      const id = periodKey.slice(5);
      const found = plans.find((p) => p.id === id) ?? null;
      if (found) {
        return {
          startDate: found.start_date,
          endDate: found.end_date,
          selectedPlan: found,
        };
      }
    }
    const m = getMonthDateRange(todayStr);
    return { startDate: m.start, endDate: m.end, selectedPlan: null };
  }, [periodKey, todayStr, plans]);

  const stats = useMemo(
    () =>
      computePeriodStats({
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
        airdrops,
      }),
    [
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
      airdrops,
    ]
  );

  const activePlanForBanner =
    selectedPlan ?? plans.find((p) => p.active && p.start_date <= todayStr && p.end_date >= todayStr) ?? null;

  const uniqueNoteSlotTitles = useMemo(() => {
    const set = new Set<string>();
    for (const l of logs) {
      if (l.notes.trim().length > 0) set.add(l.snapshot_title);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const filteredNotes = useMemo(
    () => searchNoteHistory(logs, noteQuery, noteSlotFilter),
    [logs, noteQuery, noteSlotFilter]
  );

  const hasAnyData = logs.length > 0 || plans.length > 0;

  return (
    <div className="space-y-6">
      {/* Header & Period Switcher */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-text-primary">
            Statistik
          </h1>
          <p className="text-sm text-text-secondary">
            Pola konsistensi untuk membantumu menyesuaikan jadwal secara tenang.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="stats-period-select" className="text-xs text-text-secondary">
            Periode:
          </label>
          <select
            id="stats-period-select"
            value={periodKey}
            onChange={(e) => setPeriodKey(e.target.value)}
            className="min-h-[42px] px-3 rounded-control bg-surface border border-border text-sm text-text-primary"
          >
            <option value="week">Minggu ini</option>
            <option value="month">Bulan ini</option>
            {plans.map((p) => (
              <option key={p.id} value={`plan:${p.id}`}>
                Rencana: {p.name}
              </option>
            ))}
          </select>
        </div>
      </header>

      {!hasAnyData ? (
        <EmptyState
          icon={<BarChart3 className="w-5 h-5" />}
          title="Belum ada data evaluasi"
          description="Statistik konsistensi, streak, dan pola slot akan muncul setelah kamu membuat jadwal dan mengisi evaluasi malam pertama."
          action={
            <Link
              to="/jadwal"
              className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-control bg-primary-btn text-primary-fg hover:bg-primary-btn-hover text-sm font-medium"
            >
              Mulai buat jadwal
            </Link>
          }
        />
      ) : (
        <>
          {/* Summary KPI Row */}
          <section
            aria-label="Ringkasan statistik utama"
            className="grid grid-cols-1 sm:grid-cols-3 gap-4"
          >
            <div className="rounded-card border border-border bg-surface p-5 space-y-1.5">
              <p className="text-xs font-medium text-text-secondary">
                Rata-rata ketercapaian
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums text-text-primary">
                {stats.overallPercent !== null ? `${stats.overallPercent}%` : '—'}
              </p>
              <p className="text-xs text-text-secondary tabular-nums">
                {stats.evaluatedDaysCount} dari {stats.eligibleDaysCount} hari terjadwal dievaluasi
                {stats.holidayCount > 0 ? ` · ${stats.holidayCount} hari libur` : ''}
              </p>
            </div>

            <div className="rounded-card border border-border bg-surface p-5 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-text-secondary">
                  Streak saat ini
                </p>
                <Flame className="w-4 h-4 text-neon-cyan" aria-hidden="true" />
              </div>
              <p className="text-3xl font-bold font-mono tabular-nums text-text-primary">
                {stats.streak.currentStreak}{' '}
                <span className="text-base font-normal text-text-secondary">hari</span>
              </p>
              <p className="text-xs text-text-secondary">
                Minimal {stats.streak.threshold}% selesai · Terpanjang:{' '}
                <span className="font-mono tabular-nums">{stats.streak.longestStreak}</span> hari
              </p>
            </div>

            <div className="rounded-card border border-border bg-surface p-5 space-y-1.5">
              <p className="text-xs font-medium text-text-secondary">
                Progres rencana
              </p>
              {activePlanForBanner ? (
                (() => {
                  const prog = getPlanProgress(activePlanForBanner, todayStr);
                  return (
                    <>
                      <p className="text-lg font-semibold text-text-primary truncate">
                        <JapaneseText text={activePlanForBanner.name} />
                      </p>
                      <p className="text-sm text-neon-cyan font-medium tabular-nums">
                        {prog.label}
                      </p>
                      <div className="h-1.5 rounded-full bg-muted overflow-hidden pt-0">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${prog.percent}%` }}
                        />
                      </div>
                    </>
                  );
                })()
              ) : (
                <>
                  <p className="text-lg font-semibold text-text-primary">Tidak ada rencana aktif</p>
                  <p className="text-xs text-text-secondary">
                    Pilih rencana di dropdown periode atau aktifkan di tab Jadwal.
                  </p>
                </>
              )}
            </div>
          </section>

          {/* Calendar Heatmap + Weekly Bar Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Calendar Heatmap */}
            <section
              aria-label="Heatmap kalender evaluasi"
              className="lg:col-span-6 rounded-card border border-border bg-surface p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-text-primary">
                    Peta konsistensi harian
                  </h2>
                  <p className="text-xs text-text-secondary">
                    {formatIndonesianShortDate(startDate)} – {formatIndonesianShortDate(endDate)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-text-secondary">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-muted border border-dashed border-border" />
                    Belum diisi
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-info-soft border border-info/30" />
                    Libur
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-success-soft border border-success/50" />
                    ≥90%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label="Grid heatmap harian">
                {stats.heatmapCells.map((cell) => {
                  const dayNum = cell.date.slice(8, 10);
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => setSelectedHeatmapCell(cell)}
                      onFocus={() => setSelectedHeatmapCell(cell)}
                      aria-label={cell.label}
                      title={cell.label}
                      className={cn(
                        'min-h-[38px] rounded-md border flex flex-col items-center justify-center p-1 text-[11px] font-mono tabular-nums transition-transform active:scale-95',
                        getHeatmapCellStyle(cell)
                      )}
                    >
                      <span>{dayNum}</span>
                      {cell.state === 'evaluated' && cell.completionPercent !== null && (
                        <span className="text-[9px] opacity-90">{cell.completionPercent}%</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="min-h-[24px] text-xs text-text-secondary flex items-center justify-between gap-2 border-t border-border pt-2.5">
                <span>
                  {selectedHeatmapCell
                    ? selectedHeatmapCell.label
                    : 'Ketuk atau fokuskan tanggal untuk melihat detail persentase.'}
                </span>
                {selectedHeatmapCell && (
                  <Link
                    to={`/evaluasi/${selectedHeatmapCell.date}`}
                    className="text-primary-hover font-medium hover:underline shrink-0"
                  >
                    Buka evaluasi →
                  </Link>
                )}
              </div>
            </section>

            {/* Weekly Completion Chart (with accessible table toggle) */}
            <section
              aria-label="Grafik ketercapaian 7 hari terakhir"
              className="lg:col-span-6 rounded-card border border-border bg-surface p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-text-primary">
                    Progres 7 hari terakhir
                  </h2>
                  <p className="text-xs text-text-secondary">
                    Persentase slot selesai (tidak termasuk istirahat & hari libur).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTableAlt((v) => !v)}
                  className="min-h-[36px] px-2.5 rounded-control border border-border bg-muted text-xs font-medium text-text-secondary hover:text-text-primary inline-flex items-center gap-1.5"
                >
                  <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showTableAlt ? 'Lihat grafik' : 'Lihat tabel'}</span>
                </button>
              </div>

              {showTableAlt ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-border text-text-muted">
                        <th className="py-2 pr-3 font-medium">Tanggal</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 font-medium text-right">Capaian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {stats.weeklyChart.map((row) => (
                        <tr key={row.date}>
                          <td className="py-2 pr-3 text-text-primary tabular-nums">
                            {formatIndonesianShortDate(row.date)}
                          </td>
                          <td className="py-2 pr-3 text-text-secondary">
                            {row.state === 'holiday'
                              ? 'Hari libur'
                              : row.state === 'no_plan'
                              ? 'Tanpa jadwal'
                              : row.evaluated
                              ? 'Dievaluasi'
                              : 'Belum dievaluasi'}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums text-text-primary">
                            {row.evaluated ? `${row.completionPercent}%` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={stats.weeklyChart}
                      margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid
                        stroke="var(--border)"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="dayLabel"
                        tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
                        axisLine={{ stroke: 'var(--border)' }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: 'var(--surface-muted)' }}
                        content={<WeeklyChartTooltip />}
                      />
                      <Bar dataKey="completionPercent" radius={[6, 6, 0, 0]} maxBarSize={38}>
                        {stats.weeklyChart.map((entry) => (
                          <Cell
                            key={entry.date}
                            fill={
                              !entry.evaluated
                                ? 'var(--border)'
                                : entry.completionPercent >= streakThreshold
                                ? 'var(--primary)'
                                : 'var(--warning)'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {/* Screen-reader table equivalent always available when chart is shown */}
              {!showTableAlt && (
                <table className="sr-only">
                  <caption>Data grafik progres 7 hari terakhir</caption>
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>Capaian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.weeklyChart.map((row) => (
                      <tr key={row.date}>
                        <td>{formatIndonesianShortDate(row.date)}</td>
                        <td>{row.evaluated ? `${row.completionPercent}%` : row.state}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          {/* Most Skipped Slots & Category Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section
              aria-label="Slot paling sering dilewati"
              className="rounded-card border border-border bg-surface p-5 space-y-3"
            >
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Slot paling sering dilewati
                </h2>
                <p className="text-xs text-text-secondary">
                  Gunakan pola ini untuk menggeser jam atau durasi slot yang kurang cocok.
                </p>
              </div>

              {stats.mostSkipped.length === 0 ? (
                <p className="text-sm text-text-secondary py-4">
                  Belum ada slot yang sering dilewati pada periode ini.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {stats.mostSkipped.slice(0, 5).map((item) => (
                    <li
                      key={item.key}
                      className="rounded-control border border-border bg-muted/60 px-3.5 py-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-text-primary">
                          <JapaneseText text={item.title} />
                        </span>
                        <span className="font-mono text-xs text-neon-cyan tabular-nums">
                          {item.start_time}
                        </span>
                      </div>
                      <p className="text-xs text-text-secondary">{item.insightText}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              aria-label="Rincian per kategori"
              className="rounded-card border border-border bg-surface p-5 space-y-3"
            >
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Rincian per kategori
                </h2>
                <p className="text-xs text-text-secondary">
                  Kategori yang tidak dihitung (seperti Istirahat) ditampilkan terpisah.
                </p>
              </div>

              {stats.categoryBreakdown.length === 0 ? (
                <p className="text-sm text-text-secondary py-4">
                  Belum ada log evaluasi per kategori pada periode ini.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {stats.categoryBreakdown.map((cat) => (
                    <li
                      key={cat.category_id ?? '__none__'}
                      className="rounded-control border border-border bg-muted/60 px-3.5 py-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-text-primary">
                          {cat.category_name}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-text-secondary">
                          {cat.counts_toward_stats && cat.completionPercent !== null
                            ? `${cat.completionPercent}%`
                            : 'Tidak dihitung'}
                        </span>
                      </div>
                      <p className="text-xs text-text-secondary tabular-nums">
                        {cat.doneCount} selesai · {cat.partialCount} sebagian · {cat.skippedCount} dilewati ({cat.totalCount} total)
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Searchable Note History */}
          <section
            aria-label="Riwayat catatan evaluasi"
            className="rounded-card border border-border bg-surface p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-text-primary">
                  Riwayat catatan
                </h2>
                <p className="text-xs text-text-secondary">
                  Telusuri semua catatan evaluasi berdasarkan topik atau nama slot.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 sm:w-auto w-full">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={noteQuery}
                    onChange={(e) => setNoteQuery(e.target.value)}
                    placeholder="Cari isi catatan…"
                    aria-label="Cari isi catatan"
                    className="w-full sm:w-56 min-h-[42px] pl-9 pr-3 rounded-control bg-muted border border-border text-sm"
                  />
                </div>
                <select
                  value={noteSlotFilter}
                  onChange={(e) => setNoteSlotFilter(e.target.value)}
                  aria-label="Filter menurut judul slot"
                  className="min-h-[42px] px-3 rounded-control bg-muted border border-border text-sm"
                >
                  <option value="">Semua slot</option>
                  {uniqueNoteSlotTitles.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredNotes.length === 0 ? (
              <p className="text-sm text-text-secondary py-3">
                Belum ada catatan evaluasi yang cocok dengan pencarian.
              </p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {filteredNotes.slice(0, 30).map((log) => (
                  <li key={log.id} className="py-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono text-neon-cyan tabular-nums">
                          {formatIndonesianShortDate(log.date)} · {log.snapshot_start_time}
                        </span>
                        <span className="text-sm font-medium text-text-primary">
                          <JapaneseText text={log.snapshot_title} />
                        </span>
                      </div>
                      <EvalStatusBadge status={log.status} />
                    </div>
                    <p className="text-sm text-text-secondary break-words">
                      <JapaneseText text={log.notes} />
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
