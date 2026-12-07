import { useEffect, useState } from 'react';
import { CalendarOff, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { clearDayOverride, saveDayOverride } from '@/db/repositories';
import { formatIndonesianFullDate } from '@/domain/dateUtils';
import { detectSlotConflicts, type ResolvedDaySchedule } from '@/domain/scheduleEngine';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import { ModalSheet } from '@/ui/components/ModalSheet';
import type { Category, DayOverride, DayOverridePatch, OverrideSlotDraft } from '@/types/models';

interface DayOverrideModalProps {
  open: boolean;
  onClose: () => void;
  date: string;
  resolved: ResolvedDaySchedule;
  existingOverride: DayOverride | null;
  categories: Category[];
}

export function DayOverrideModal({
  open,
  onClose,
  date,
  resolved,
  existingOverride,
  categories,
}: DayOverrideModalProps) {
  const addToast = useAppStore((s) => s.addToast);

  const [mode, setMode] = useState<'normal' | 'holiday' | 'custom_slots'>('normal');
  const [note, setNote] = useState('');
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [modifiedSlots, setModifiedSlots] = useState<OverrideSlotDraft[]>([]);
  const [addedSlots, setAddedSlots] = useState<OverrideSlotDraft[]>([]);
  const [saving, setSaving] = useState(false);

  // Add-slot mini form
  const [newTitle, setNewTitle] = useState('');
  const [newStart, setNewStart] = useState('19:00');
  const [newDuration, setNewDuration] = useState(60);
  const [newCategoryId, setNewCategoryId] = useState('');

  useEffect(() => {
    if (!open) return;
    if (existingOverride?.kind === 'holiday') {
      setMode('holiday');
      setNote(existingOverride.note);
      setRemovedIds([]);
      setModifiedSlots([]);
      setAddedSlots([]);
    } else if (existingOverride?.kind === 'custom_slots' && existingOverride.patch) {
      setMode('custom_slots');
      setNote(existingOverride.note);
      setRemovedIds(existingOverride.patch.removed_slot_ids);
      setModifiedSlots(existingOverride.patch.modified_slots);
      setAddedSlots(existingOverride.patch.added_slots);
    } else {
      setMode('custom_slots');
      setNote('');
      setRemovedIds([]);
      setModifiedSlots([]);
      setAddedSlots([]);
    }
    setNewTitle('');
    setNewStart('19:00');
    setNewDuration(60);
    setNewCategoryId(categories[0]?.id ?? '');
  }, [open, existingOverride, categories]);

  const baseSlots = resolved.slots.filter((s) => !s.is_override_added);

  const effectivePreviewSlots = [
    ...baseSlots
      .filter((s) => !removedIds.includes(s.slot_id))
      .map((s) => {
        const mod = modifiedSlots.find((m) => m.id === s.slot_id);
        return {
          id: s.slot_id,
          title: mod ? mod.title : s.title,
          start_time: mod ? mod.start_time : s.start_time,
          duration_minutes: mod ? mod.duration_minutes : s.duration_minutes,
        };
      }),
    ...addedSlots.map((a) => ({
      id: a.id,
      title: a.title,
      start_time: a.start_time,
      duration_minutes: a.duration_minutes,
    })),
  ];

  const conflicts = mode === 'custom_slots' ? detectSlotConflicts(effectivePreviewSlots) : [];

  const handleToggleRemoveBase = (slotId: string) => {
    setRemovedIds((prev) =>
      prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId]
    );
  };

  const handleModifyBase = (
    slot: ResolvedDaySchedule['slots'][number],
    patch: Partial<Pick<OverrideSlotDraft, 'start_time' | 'duration_minutes' | 'title'>>
  ) => {
    setModifiedSlots((prev) => {
      const existing = prev.find((m) => m.id === slot.slot_id);
      const next: OverrideSlotDraft = existing
        ? { ...existing, ...patch }
        : {
            id: slot.slot_id,
            start_time: patch.start_time ?? slot.start_time,
            duration_minutes: patch.duration_minutes ?? slot.duration_minutes,
            title: patch.title ?? slot.title,
            category_id: slot.category_id,
            color: slot.color,
            icon: slot.icon,
            plan_id: slot.plan_id,
          };
      return [...prev.filter((m) => m.id !== slot.slot_id), next];
    });
  };

  const handleAddExtraSlot = () => {
    if (!newTitle.trim()) return;
    const cat = categories.find((c) => c.id === newCategoryId);
    setAddedSlots((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        title: newTitle.trim(),
        start_time: newStart,
        duration_minutes: Math.max(5, Number(newDuration) || 30),
        category_id: newCategoryId || null,
        color: cat?.color ?? 'cyan',
        icon: cat?.icon ?? null,
        plan_id: resolved.activePlans[0]?.id ?? null,
      },
    ]);
    setNewTitle('');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (mode === 'normal') {
        await clearDayOverride(date);
        addToast({ message: 'Jadwal tanggal ini dikembalikan ke template.', tone: 'neutral' });
      } else if (mode === 'holiday') {
        await saveDayOverride({
          date,
          kind: 'holiday',
          note: note.trim() || 'Hari libur',
          patch: null,
        });
        addToast({
          message: 'Tanggal ditandai sebagai hari libur (tidak memutus streak).',
          tone: 'success',
        });
      } else {
        const hasAnyPatch =
          removedIds.length > 0 || modifiedSlots.length > 0 || addedSlots.length > 0;
        if (!hasAnyPatch) {
          await clearDayOverride(date);
        } else {
          const patch: DayOverridePatch = {
            removed_slot_ids: removedIds,
            modified_slots: modifiedSlots,
            added_slots: addedSlots,
          };
          await saveDayOverride({
            date,
            kind: 'custom_slots',
            note: note.trim(),
            patch,
          });
        }
        addToast({
          message: 'Penyesuaian khusus tanggal ini tersimpan. Template utama tidak berubah.',
          tone: 'success',
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Sesuaikan tanggal ini"
      description={formatIndonesianFullDate(date)}
      maxWidthClass="sm:max-w-xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMode('custom_slots')}
            className={`min-h-[44px] px-3 py-2 rounded-control border text-sm font-medium text-left transition-colors ${
              mode === 'custom_slots'
                ? 'bg-primary-soft border-primary text-text-primary'
                : 'bg-muted border-border text-text-secondary hover:text-text-primary'
            }`}
          >
            Ubah slot hari ini saja
          </button>
          <button
            type="button"
            onClick={() => setMode('holiday')}
            className={`min-h-[44px] px-3 py-2 rounded-control border text-sm font-medium text-left flex items-center gap-2 transition-colors ${
              mode === 'holiday'
                ? 'bg-primary-soft border-primary text-text-primary'
                : 'bg-muted border-border text-text-secondary hover:text-text-primary'
            }`}
          >
            <CalendarOff className="w-4 h-4 shrink-0" />
            <span>Tandai hari libur</span>
          </button>
        </div>

        {mode === 'holiday' ? (
          <div className="rounded-card border border-border bg-muted p-4 space-y-3">
            <p className="text-sm text-text-secondary">
              Hari libur tidak dihitung dalam persentase selesai dan tidak memutus streak.
            </p>
            <div>
              <label
                htmlFor="holiday-note-input"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Catatan libur (opsional)
              </label>
              <input
                id="holiday-note-input"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: Libur akhir pekan / urusan keluarga"
                className="w-full min-h-[44px] px-3 rounded-control bg-surface border border-border text-text-primary"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-text-secondary">
              Perubahan di sini hanya berlaku untuk tanggal ini dan tidak mengubah template jadwal.
            </p>

            {baseSlots.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Slot dari template
                </h3>
                {baseSlots.map((slot) => {
                  const isRemoved = removedIds.includes(slot.slot_id);
                  const mod = modifiedSlots.find((m) => m.id === slot.slot_id);
                  const curStart = mod?.start_time ?? slot.start_time;
                  const curDur = mod?.duration_minutes ?? slot.duration_minutes;

                  return (
                    <div
                      key={slot.slot_id}
                      className={`rounded-control border p-3 flex flex-col gap-2 ${
                        isRemoved
                          ? 'bg-muted/60 border-border opacity-60'
                          : 'bg-surface border-border'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-text-primary">
                          {slot.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleRemoveBase(slot.slot_id)}
                          className="min-h-[36px] px-2.5 rounded-control text-xs font-medium border border-border text-text-secondary hover:text-text-primary"
                        >
                          {isRemoved ? 'Tampilkan lagi' : 'Lewati hari ini'}
                        </button>
                      </div>
                      {!isRemoved && (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-text-muted mb-1">
                              Jam mulai
                            </label>
                            <input
                              type="time"
                              value={curStart}
                              onChange={(e) =>
                                handleModifyBase(slot, { start_time: e.target.value })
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
                              value={curDur}
                              onChange={(e) =>
                                handleModifyBase(slot, {
                                  duration_minutes: Math.max(5, Number(e.target.value) || 30),
                                })
                              }
                              className="w-full min-h-[40px] px-2.5 rounded-control bg-muted border border-border font-mono text-sm"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {addedSlots.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Slot tambahan khusus tanggal ini
                </h3>
                {addedSlots.map((slot) => (
                  <div
                    key={slot.id}
                    className="rounded-control border border-neon-cyan/30 bg-surface p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-medium text-text-primary">{slot.title}</p>
                      <p className="text-xs text-text-secondary font-mono tabular-nums">
                        {slot.start_time} · {slot.duration_minutes} mnt
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAddedSlots((prev) => prev.filter((a) => a.id !== slot.id))
                      }
                      aria-label={`Hapus slot tambahan ${slot.title}`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-control text-danger hover:bg-danger-soft"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-card border border-border bg-muted p-3 space-y-3">
              <p className="text-xs font-semibold text-text-primary">
                Tambah slot khusus untuk tanggal ini
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Nama kegiatan"
                  className="sm:col-span-2 min-h-[42px] px-3 rounded-control bg-surface border border-border text-sm"
                />
                <input
                  type="time"
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  aria-label="Jam mulai slot tambahan"
                  className="min-h-[42px] px-3 rounded-control bg-surface border border-border font-mono text-sm"
                />
                <input
                  type="number"
                  min={5}
                  max={720}
                  step={5}
                  value={newDuration}
                  onChange={(e) => setNewDuration(Number(e.target.value))}
                  aria-label="Durasi menit slot tambahan"
                  className="min-h-[42px] px-3 rounded-control bg-surface border border-border font-mono text-sm"
                />
                <select
                  value={newCategoryId}
                  onChange={(e) => setNewCategoryId(e.target.value)}
                  aria-label="Kategori slot tambahan"
                  className="min-h-[42px] px-3 rounded-control bg-surface border border-border text-sm"
                >
                  <option value="">Tanpa kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleAddExtraSlot}
                  disabled={!newTitle.trim()}
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah slot</span>
                </Button>
              </div>
            </div>

            {conflicts.length > 0 && (
              <div
                role="alert"
                className="rounded-control border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning"
              >
                {conflicts[0].message}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
          {existingOverride ? (
            <Button
              variant="tertiary"
              size="sm"
              onClick={async () => {
                await clearDayOverride(date);
                addToast({
                  message: 'Penyesuaian tanggal ini dihapus.',
                  tone: 'neutral',
                });
                onClose();
              }}
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset ke template</span>
            </Button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Batal
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? 'Menyimpan…' : 'Simpan penyesuaian'}
            </Button>
          </div>
        </div>
      </div>
    </ModalSheet>
  );
}
