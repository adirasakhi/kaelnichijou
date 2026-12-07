import {
  useMemo,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Coins,
  Edit3,
  ExternalLink,
  Gift,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db } from '@/db/database';
import {
  addAirdropToSingleDay,
  addAirdropToTemplate,
  restoreAirdrop,
  saveAirdrop,
  softDeleteAirdrop,
} from '@/db/repositories';
import {
  formatDurationIndonesian,
  formatIndonesianShortDate,
  toLocalDateString,
  WEEKDAY_LABELS_ID,
  WEEKDAY_ORDER_MON_FIRST,
} from '@/domain/dateUtils';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import { EmptyState } from '@/ui/components/EmptyState';
import { JapaneseText } from '@/ui/components/JapaneseText';
import { ModalSheet } from '@/ui/components/ModalSheet';
import type { AirdropItem, AirdropStatus, WeekdayKey } from '@/types/models';
import { cn } from '@/utils/cn';

const KIND_PRESETS = [
  'Testnet',
  'Retroactive',
  'Daily Check-in',
  'Point Farming',
  'DePIN',
  'Quest / Social',
  'Node',
] as const;

const STATUS_TABS: Array<{ key: 'all' | AirdropStatus; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'active', label: 'Aktif' },
  { key: 'waiting_tge', label: 'Menunggu TGE' },
  { key: 'claimable', label: 'Claimable' },
  { key: 'done', label: 'Selesai' },
];

const STATUS_META: Record<
  AirdropStatus,
  { label: string; badgeClass: string; icon: typeof Rocket }
> = {
  active: {
    label: 'Aktif',
    badgeClass: 'bg-primary-soft text-primary-hover border-primary/40',
    icon: Rocket,
  },
  waiting_tge: {
    label: 'Menunggu TGE',
    badgeClass: 'bg-warning-soft text-warning border-warning/30',
    icon: Clock,
  },
  claimable: {
    label: 'Claimable',
    badgeClass: 'bg-info-soft text-neon-cyan border-neon-cyan/40',
    icon: Gift,
  },
  done: {
    label: 'Selesai',
    badgeClass: 'bg-success-soft text-success border-success/30',
    icon: CheckCircle2,
  },
};

function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function formatWeekdaysSummary(days: WeekdayKey[]): string {
  if (days.length === 0 || days.length === 7) return 'Setiap hari';
  return days.map((d) => WEEKDAY_LABELS_ID[d].slice(0, 3)).join(', ');
}

export function AirdropPage() {
  const addToast = useAppStore((s) => s.addToast);
  const todayStr = toLocalDateString();

  const airdrops = useLiveQuery(
    () => db.airdrops.filter((a) => a.deleted_at === null).toArray(),
    [],
    []
  );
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

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | AirdropStatus>('all');
  const [kindFilter, setKindFilter] = useState('');
  const [search, setSearch] = useState('');

  // Add/Edit Modal State
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [kindSelect, setKindSelect] = useState<string>('Testnet');
  const [customKind, setCustomKind] = useState('');
  const [tgeDate, setTgeDate] = useState('');
  const [capitalUsd, setCapitalUsd] = useState('0');
  const [status, setStatus] = useState<AirdropStatus>('active');
  const [notes, setNotes] = useState('');
  const [schedEnabled, setSchedEnabled] = useState(false);
  const [schedTime, setSchedTime] = useState('20:00');
  const [schedDuration, setSchedDuration] = useState(15);
  const [schedWeekdays, setSchedWeekdays] = useState<WeekdayKey[]>([]);
  const [schedCategoryId, setSchedCategoryId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Dual-Mode Schedule Modal State
  const [schedModalAirdrop, setSchedModalAirdrop] = useState<AirdropItem | null>(null);
  const [schedTab, setSchedTab] = useState<'routine' | 'template_or_day'>('routine');
  const [mRoutineEnabled, setMRoutineEnabled] = useState(true);
  const [mRoutineTime, setMRoutineTime] = useState('20:00');
  const [mRoutineDuration, setMRoutineDuration] = useState(15);
  const [mRoutineWeekdays, setMRoutineWeekdays] = useState<WeekdayKey[]>([]);
  const [mRoutineCatId, setMRoutineCatId] = useState('');

  const [mTargetKind, setMTargetKind] = useState<'template' | 'single_day'>('template');
  const [mTemplateId, setMTemplateId] = useState('');
  const [mEffectiveFrom, setMEffectiveFrom] = useState(todayStr);
  const [mSingleDate, setMSingleDate] = useState(todayStr);
  const [mTargetTime, setMTargetTime] = useState('20:00');
  const [mTargetDuration, setMTargetDuration] = useState(15);
  const [mTargetCatId, setMTargetCatId] = useState('');
  const [mSaving, setMSaving] = useState(false);

  const uniqueKinds = useMemo(() => {
    const set = new Set<string>(KIND_PRESETS);
    for (const a of airdrops) {
      if (a.kind.trim()) set.add(a.kind.trim());
    }
    return Array.from(set);
  }, [airdrops]);

  const filteredAirdrops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...airdrops]
      .filter((a) => {
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (kindFilter && a.kind !== kindFilter) return false;
        if (q) {
          const hay = `${a.name} ${a.kind} ${a.notes} ${a.url}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order: Record<AirdropStatus, number> = {
          claimable: 0,
          active: 1,
          waiting_tge: 2,
          done: 3,
        };
        if (order[a.status] !== order[b.status]) {
          return order[a.status] - order[b.status];
        }
        return b.updated_at.localeCompare(a.updated_at);
      });
  }, [airdrops, statusFilter, kindFilter, search]);

  const openNewAirdrop = () => {
    setEditingId(undefined);
    setName('');
    setUrl('');
    setKindSelect('Testnet');
    setCustomKind('');
    setTgeDate('');
    setCapitalUsd('0');
    setStatus('active');
    setNotes('');
    setSchedEnabled(false);
    setSchedTime('20:00');
    setSchedDuration(15);
    setSchedWeekdays([]);
    setSchedCategoryId(categories[0]?.id ?? '');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditAirdrop = (item: AirdropItem) => {
    const isPreset = (KIND_PRESETS as readonly string[]).includes(item.kind);
    setEditingId(item.id);
    setName(item.name);
    setUrl(item.url);
    setKindSelect(isPreset ? item.kind : 'Lainnya');
    setCustomKind(isPreset ? '' : item.kind);
    setTgeDate(item.tge_date ?? '');
    setCapitalUsd(String(item.capital_usd ?? 0));
    setStatus(item.status);
    setNotes(item.notes);
    setSchedEnabled(item.schedule_enabled);
    setSchedTime(item.schedule_time ?? '20:00');
    setSchedDuration(item.schedule_duration_minutes || 15);
    setSchedWeekdays(item.schedule_weekdays ?? []);
    setSchedCategoryId(item.schedule_category_id ?? categories[0]?.id ?? '');
    setFormError(null);
    setFormOpen(true);
  };

  const openScheduleModal = (item: AirdropItem) => {
    setSchedModalAirdrop(item);
    setSchedTab('routine');
    setMRoutineEnabled(true);
    setMRoutineTime(item.schedule_time ?? '20:00');
    setMRoutineDuration(item.schedule_duration_minutes || 15);
    setMRoutineWeekdays(item.schedule_weekdays ?? []);
    setMRoutineCatId(item.schedule_category_id ?? categories[0]?.id ?? '');

    setMTargetKind(templates.length > 0 ? 'template' : 'single_day');
    setMTemplateId(templates[0]?.id ?? '');
    setMEffectiveFrom(todayStr);
    setMSingleDate(todayStr);
    setMTargetTime(item.schedule_time ?? '20:00');
    setMTargetDuration(item.schedule_duration_minutes || 15);
    setMTargetCatId(item.schedule_category_id ?? categories[0]?.id ?? '');
  };

  const toggleWeekday = (
    day: WeekdayKey,
    setter: Dispatch<SetStateAction<WeekdayKey[]>>
  ) => {
    setter((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Nama airdrop wajib diisi.');
      return;
    }
    const resolvedKind =
      kindSelect === 'Lainnya' ? customKind.trim() || 'Lainnya' : kindSelect;

    setSaving(true);
    setFormError(null);
    try {
      await saveAirdrop({
        id: editingId,
        name: name.trim(),
        url,
        kind: resolvedKind,
        tge_date: tgeDate || null,
        capital_usd: Number(capitalUsd) || 0,
        status,
        notes,
        schedule_enabled: schedEnabled,
        schedule_time: schedEnabled ? schedTime || '20:00' : null,
        schedule_duration_minutes: schedDuration,
        schedule_weekdays: schedWeekdays,
        schedule_category_id: schedCategoryId || null,
      });
      setFormOpen(false);
      addToast({
        message: editingId ? 'Data airdrop diperbarui.' : 'Airdrop ditambahkan.',
        tone: 'success',
      });
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan airdrop.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveScheduleModal = async () => {
    if (!schedModalAirdrop) return;
    setMSaving(true);
    try {
      if (schedTab === 'routine') {
        await saveAirdrop({
          id: schedModalAirdrop.id,
          name: schedModalAirdrop.name,
          url: schedModalAirdrop.url,
          kind: schedModalAirdrop.kind,
          tge_date: schedModalAirdrop.tge_date,
          capital_usd: schedModalAirdrop.capital_usd,
          status: schedModalAirdrop.status,
          notes: schedModalAirdrop.notes,
          schedule_enabled: mRoutineEnabled,
          schedule_time: mRoutineEnabled ? mRoutineTime || '20:00' : null,
          schedule_duration_minutes: mRoutineDuration,
          schedule_weekdays: mRoutineWeekdays,
          schedule_category_id: mRoutineCatId || null,
        });
        addToast({
          message: mRoutineEnabled
            ? `Jadwal rutin "${schedModalAirdrop.name}" aktif jam ${mRoutineTime}.`
            : `Jadwal rutin "${schedModalAirdrop.name}" dinonaktifkan.`,
          tone: 'success',
        });
      } else if (mTargetKind === 'template') {
        if (!mTemplateId) {
          addToast({
            message: 'Pilih template jadwal tujuan terlebih dahulu.',
            tone: 'warning',
          });
          setMSaving(false);
          return;
        }
        await addAirdropToTemplate({
          airdrop: schedModalAirdrop,
          templateId: mTemplateId,
          startTime: mTargetTime || '20:00',
          durationMinutes: mTargetDuration,
          effectiveFrom: mEffectiveFrom || todayStr,
          categoryId: mTargetCatId || null,
        });
        addToast({
          message: `"${schedModalAirdrop.name}" ditambahkan ke template jadwal.`,
          tone: 'success',
        });
      } else {
        await addAirdropToSingleDay({
          airdrop: schedModalAirdrop,
          date: mSingleDate || todayStr,
          startTime: mTargetTime || '20:00',
          durationMinutes: mTargetDuration,
          categoryId: mTargetCatId || null,
        });
        addToast({
          message: `"${schedModalAirdrop.name}" ditambahkan ke jadwal ${formatIndonesianShortDate(
            mSingleDate || todayStr
          )}.`,
          tone: 'success',
        });
      }
      setSchedModalAirdrop(null);
    } catch (err) {
      addToast({
        message:
          err instanceof Error ? err.message : 'Gagal menambahkan ke jadwal.',
        tone: 'danger',
      });
    } finally {
      setMSaving(false);
    }
  };

  const handleDelete = async (item: AirdropItem) => {
    await softDeleteAirdrop(item.id);
    addToast({
      message: `Airdrop "${item.name}" dihapus.`,
      tone: 'neutral',
      actionLabel: 'Batalkan',
      onAction: async () => {
        await restoreAirdrop(item.id);
      },
    });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-text-primary">
            Airdrop
          </h1>
          <p className="text-sm text-text-secondary">
            Simpan link proyek yang sedang digarap dan jadwalkan agar muncul di Hari Ini & Evaluasi.
          </p>
        </div>

        <Button onClick={openNewAirdrop}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Tambah airdrop</span>
        </Button>
      </header>

      {/* Filters */}
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="Filter status airdrop"
          className="inline-flex flex-wrap gap-1.5 p-1 rounded-card bg-surface border border-border"
        >
          {STATUS_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === t.key}
              onClick={() => setStatusFilter(t.key)}
              className={cn(
                'min-h-[38px] px-3 rounded-control text-xs sm:text-sm font-medium transition-colors',
                statusFilter === t.key
                  ? 'bg-primary-soft text-text-primary border border-primary/40'
                  : 'text-text-secondary hover:text-text-primary border border-transparent'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-8 relative">
            <Search
              className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama airdrop, jenis, atau catatan…"
              aria-label="Cari airdrop"
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-control bg-muted border border-border text-sm"
            />
          </div>

          <div className="sm:col-span-4">
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value)}
              aria-label="Filter jenis airdrop"
              className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
            >
              <option value="">Semua jenis</option>
              {uniqueKinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Airdrop List */}
      {filteredAirdrops.length === 0 ? (
        <EmptyState
          icon={<Rocket className="w-5 h-5" />}
          title={
            search || kindFilter || statusFilter !== 'all'
              ? 'Tidak ada airdrop yang cocok'
              : 'Belum ada daftar airdrop'
          }
          description={
            search || kindFilter || statusFilter !== 'all'
              ? 'Coba ubah kata kunci atau reset filter untuk melihat daftar lainnya.'
              : 'Catat link airdrop yang sedang dikerjakan lengkap dengan jenis, perkiraan TGE, modal, dan jadwal pengingat.'
          }
          action={
            search || kindFilter || statusFilter !== 'all' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setKindFilter('');
                  setStatusFilter('all');
                }}
              >
                Reset filter
              </Button>
            ) : (
              <Button onClick={openNewAirdrop}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Tambah airdrop pertama</span>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAirdrops.map((item) => {
            const stMeta = STATUS_META[item.status];
            const StatusIcon = stMeta.icon;

            return (
              <article
                key={item.id}
                className="rounded-card border border-border bg-surface p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <h2 className="text-base sm:text-lg font-semibold text-text-primary break-words">
                        <JapaneseText text={item.name} />
                      </h2>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border',
                            stMeta.badgeClass
                          )}
                        >
                          <StatusIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{stMeta.label}</span>
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-muted text-text-secondary border border-border">
                          {item.kind}
                        </span>
                      </div>
                    </div>

                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 rounded-control bg-primary-soft text-primary-hover border border-primary/30 hover:bg-primary/20 text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <span>Buka link</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  <p className="text-xs font-mono text-text-muted truncate">
                    {getHostname(item.url)}
                  </p>

                  <div className="grid grid-cols-2 gap-2.5 rounded-control border border-border bg-muted/50 px-3 py-2.5 text-xs">
                    <div>
                      <p className="text-text-muted">Perkiraan TGE</p>
                      <p className="font-medium text-text-primary tabular-nums mt-0.5">
                        {item.tge_date
                          ? formatIndonesianShortDate(item.tge_date)
                          : 'Belum ditentukan'}
                      </p>
                    </div>
                    <div>
                      <p className="text-text-muted flex items-center gap-1">
                        <Coins className="w-3 h-3" aria-hidden="true" />
                        <span>Modal keluar</span>
                      </p>
                      <p className="font-mono font-medium text-text-primary tabular-nums mt-0.5">
                        {formatUsd(item.capital_usd)}
                      </p>
                    </div>
                  </div>

                  {item.schedule_enabled && item.schedule_time && (
                    <div className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-control bg-info-soft text-neon-cyan border border-neon-cyan/30">
                      <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="tabular-nums">
                        Rutin {item.schedule_time} (
                        {formatDurationIndonesian(item.schedule_duration_minutes)}) ·{' '}
                        {formatWeekdaysSummary(item.schedule_weekdays)}
                      </span>
                    </div>
                  )}

                  {item.notes && (
                    <p className="text-xs sm:text-sm text-text-secondary break-words">
                      <JapaneseText text={item.notes} />
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openScheduleModal(item)}
                  >
                    <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Jadwalkan</span>
                  </Button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditAirdrop(item)}
                      aria-label={`Ubah airdrop ${item.name}`}
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary hover:bg-muted"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(item)}
                      aria-label={`Hapus airdrop ${item.name}`}
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-danger hover:bg-danger-soft"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL: ADD / EDIT AIRDROP */}
      <ModalSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Ubah data airdrop' : 'Tambah airdrop'}
        description="Simpan link garapan agar mudah diakses dan dijadwalkan setiap hari."
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={handleSaveForm} className="space-y-4">
          <div>
            <label
              htmlFor="ad-name-input"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Nama airdrop <span className="text-danger">*</span>
            </label>
            <input
              id="ad-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setFormError(null);
                setName(e.target.value);
              }}
              placeholder="Contoh: Monad Testnet / Abstract XP"
              className="w-full min-h-[44px] px-3.5 rounded-control bg-muted border border-border text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="ad-url-input"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Link airdrop <span className="text-danger">*</span>
            </label>
            <input
              id="ad-url-input"
              type="url"
              value={url}
              onChange={(e) => {
                setFormError(null);
                setUrl(e.target.value);
              }}
              placeholder="https://app.contoh-airdrop.xyz"
              className="w-full min-h-[44px] px-3.5 rounded-control bg-muted border border-border text-sm font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ad-kind-select"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Jenis airdrop
              </label>
              <select
                id="ad-kind-select"
                value={kindSelect}
                onChange={(e) => setKindSelect(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
              >
                {KIND_PRESETS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
                <option value="Lainnya">Lainnya (tulis sendiri)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="ad-status-select"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Status
              </label>
              <select
                id="ad-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as AirdropStatus)}
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
              >
                <option value="active">Aktif</option>
                <option value="waiting_tge">Menunggu TGE</option>
                <option value="claimable">Claimable</option>
                <option value="done">Selesai</option>
              </select>
            </div>
          </div>

          {kindSelect === 'Lainnya' && (
            <div>
              <label
                htmlFor="ad-custom-kind"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Nama jenis khusus
              </label>
              <input
                id="ad-custom-kind"
                type="text"
                value={customKind}
                onChange={(e) => setCustomKind(e.target.value)}
                placeholder="Misal: Kaito Yaps / Galxe"
                className="w-full min-h-[44px] px-3.5 rounded-control bg-muted border border-border text-sm"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ad-tge-input"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Tanggal kemungkinan TGE (opsional)
              </label>
              <input
                id="ad-tge-input"
                type="date"
                value={tgeDate}
                onChange={(e) => setTgeDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="ad-capital-input"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Modal dikeluarkan ($)
              </label>
              <input
                id="ad-capital-input"
                type="number"
                min={0}
                step="0.01"
                value={capitalUsd}
                onChange={(e) => setCapitalUsd(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="ad-notes-input"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Catatan / tugas harian (opsional)
            </label>
            <textarea
              id="ad-notes-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Claim faucet harian, swap 3x, check-in streak"
              className="w-full px-3.5 py-2.5 rounded-control bg-muted border border-border text-sm"
            />
          </div>

          {/* Direct routine schedule toggle */}
          <div className="rounded-card border border-border bg-muted/50 p-3.5 space-y-3">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-text-primary flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-neon-cyan" aria-hidden="true" />
                  <span>Tambahkan ke jadwal rutin harian</span>
                </p>
                <p className="text-xs text-text-secondary">
                  Otomatis tampil di halaman Hari Ini & Evaluasi malam.
                </p>
              </div>
              <input
                type="checkbox"
                checked={schedEnabled}
                onChange={(e) => setSchedEnabled(e.target.checked)}
                className="w-5 h-5 accent-primary shrink-0"
              />
            </label>

            {schedEnabled && (
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Jam mulai
                    </label>
                    <input
                      type="time"
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Durasi (menit)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={360}
                      step={5}
                      value={schedDuration}
                      onChange={(e) =>
                        setSchedDuration(Math.max(5, Number(e.target.value) || 15))
                      }
                      className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Kategori
                    </label>
                    <select
                      value={schedCategoryId}
                      onChange={(e) => setSchedCategoryId(e.target.value)}
                      className="w-full min-h-[40px] px-2 rounded-control bg-surface border border-border text-xs sm:text-sm"
                    >
                      <option value="">Tanpa kategori</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] text-text-muted mb-1.5">
                    Hari aktif (kosongkan semua = setiap hari)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_ORDER_MON_FIRST.map((wk) => {
                      const active = schedWeekdays.includes(wk);
                      return (
                        <button
                          key={wk}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleWeekday(wk, setSchedWeekdays)}
                          className={cn(
                            'min-h-[34px] px-2.5 rounded-control border text-xs font-medium transition-colors',
                            active
                              ? 'bg-primary-soft border-primary text-text-primary'
                              : 'bg-surface border-border text-text-secondary'
                          )}
                        >
                          {WEEKDAY_LABELS_ID[wk].slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {formError && (
            <p role="alert" className="text-xs text-danger">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button
              variant="secondary"
              onClick={() => setFormOpen(false)}
              disabled={saving}
            >
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan…' : editingId ? 'Simpan perubahan' : 'Simpan airdrop'}
            </Button>
          </div>
        </form>
      </ModalSheet>

      {/* MODAL: DUAL-MODE SCHEDULE INTEGRATION */}
      <ModalSheet
        open={schedModalAirdrop !== null}
        onClose={() => setSchedModalAirdrop(null)}
        title="Jadwalkan airdrop"
        description={schedModalAirdrop ? schedModalAirdrop.name : undefined}
        maxWidthClass="sm:max-w-lg"
      >
        {schedModalAirdrop && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSchedTab('routine')}
                className={cn(
                  'min-h-[44px] px-3 py-2 rounded-control border text-xs sm:text-sm font-medium text-left transition-colors',
                  schedTab === 'routine'
                    ? 'bg-primary-soft border-primary text-text-primary'
                    : 'bg-muted border-border text-text-secondary'
                )}
              >
                Jadwal rutin di Airdrop
              </button>
              <button
                type="button"
                onClick={() => setSchedTab('template_or_day')}
                className={cn(
                  'min-h-[44px] px-3 py-2 rounded-control border text-xs sm:text-sm font-medium text-left transition-colors',
                  schedTab === 'template_or_day'
                    ? 'bg-primary-soft border-primary text-text-primary'
                    : 'bg-muted border-border text-text-secondary'
                )}
              >
                Ke Template / Hari Ini
              </button>
            </div>

            {schedTab === 'routine' ? (
              <div className="space-y-3 rounded-card border border-border bg-muted/40 p-3.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-sm font-medium text-text-primary">
                    Aktifkan jadwal rutin harian
                  </span>
                  <input
                    type="checkbox"
                    checked={mRoutineEnabled}
                    onChange={(e) => setMRoutineEnabled(e.target.checked)}
                    className="w-5 h-5 accent-primary"
                  />
                </label>

                {mRoutineEnabled && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-text-muted mb-1">
                          Jam mulai
                        </label>
                        <input
                          type="time"
                          value={mRoutineTime}
                          onChange={(e) => setMRoutineTime(e.target.value)}
                          className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-text-muted mb-1">
                          Durasi (menit)
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={360}
                          step={5}
                          value={mRoutineDuration}
                          onChange={(e) =>
                            setMRoutineDuration(
                              Math.max(5, Number(e.target.value) || 15)
                            )
                          }
                          className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-text-muted mb-1">
                          Kategori
                        </label>
                        <select
                          value={mRoutineCatId}
                          onChange={(e) => setMRoutineCatId(e.target.value)}
                          className="w-full min-h-[40px] px-2 rounded-control bg-surface border border-border text-xs sm:text-sm"
                        >
                          <option value="">Tanpa kategori</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] text-text-muted mb-1.5">
                        Hari aktif (kosong = setiap hari)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEKDAY_ORDER_MON_FIRST.map((wk) => {
                          const active = mRoutineWeekdays.includes(wk);
                          return (
                            <button
                              key={wk}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleWeekday(wk, setMRoutineWeekdays)}
                              className={cn(
                                'min-h-[34px] px-2.5 rounded-control border text-xs font-medium transition-colors',
                                active
                                  ? 'bg-primary-soft border-primary text-text-primary'
                                  : 'bg-surface border-border text-text-secondary'
                              )}
                            >
                              {WEEKDAY_LABELS_ID[wk].slice(0, 3)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-3 rounded-card border border-border bg-muted/40 p-3.5">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMTargetKind('template')}
                    disabled={templates.length === 0}
                    className={cn(
                      'flex-1 min-h-[40px] px-3 rounded-control border text-xs font-medium disabled:opacity-40',
                      mTargetKind === 'template'
                        ? 'bg-primary-soft border-primary text-text-primary'
                        : 'bg-surface border-border text-text-secondary'
                    )}
                  >
                    Ke Template Jadwal
                  </button>
                  <button
                    type="button"
                    onClick={() => setMTargetKind('single_day')}
                    className={cn(
                      'flex-1 min-h-[40px] px-3 rounded-control border text-xs font-medium',
                      mTargetKind === 'single_day'
                        ? 'bg-primary-soft border-primary text-text-primary'
                        : 'bg-surface border-border text-text-secondary'
                    )}
                  >
                    Khusus satu hari
                  </button>
                </div>

                {mTargetKind === 'template' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-text-muted mb-1">
                        Pilih template
                      </label>
                      <select
                        value={mTemplateId}
                        onChange={(e) => setMTemplateId(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border text-sm"
                      >
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-text-muted mb-1">
                        Berlaku mulai tanggal
                      </label>
                      <input
                        type="date"
                        value={mEffectiveFrom}
                        onChange={(e) => setMEffectiveFrom(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border text-sm"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Tanggal tujuan
                    </label>
                    <input
                      type="date"
                      value={mSingleDate}
                      onChange={(e) => setMSingleDate(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border text-sm"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Jam mulai
                    </label>
                    <input
                      type="time"
                      value={mTargetTime}
                      onChange={(e) => setMTargetTime(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Durasi (menit)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={360}
                      step={5}
                      value={mTargetDuration}
                      onChange={(e) =>
                        setMTargetDuration(Math.max(5, Number(e.target.value) || 15))
                      }
                      className="w-full min-h-[40px] px-2.5 rounded-control bg-surface border border-border font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-text-muted mb-1">
                      Kategori
                    </label>
                    <select
                      value={mTargetCatId}
                      onChange={(e) => setMTargetCatId(e.target.value)}
                      className="w-full min-h-[40px] px-2 rounded-control bg-surface border border-border text-xs sm:text-sm"
                    >
                      <option value="">Tanpa kategori</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                variant="secondary"
                onClick={() => setSchedModalAirdrop(null)}
                disabled={mSaving}
              >
                Batal
              </Button>
              <Button
                onClick={() => void handleSaveScheduleModal()}
                disabled={mSaving}
              >
                {mSaving ? 'Menyimpan…' : 'Simpan ke jadwal'}
              </Button>
            </div>
          </div>
        )}
      </ModalSheet>
    </div>
  );
}
