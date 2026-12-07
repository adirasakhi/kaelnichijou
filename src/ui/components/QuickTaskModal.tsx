import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { createTask, updateTask } from '@/db/repositories';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import { ModalSheet } from '@/ui/components/ModalSheet';
import type { Priority } from '@/types/models';

export function QuickTaskModal() {
  const open = useAppStore((s) => s.taskModalOpen);
  const draft = useAppStore((s) => s.taskDraft);
  const updateDraft = useAppStore((s) => s.updateTaskDraft);
  const closeTaskModal = useAppStore((s) => s.closeTaskModal);
  const addToast = useAppStore((s) => s.addToast);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const categories = useLiveQuery(
    () => db.categories.filter((c) => c.deleted_at === null).toArray(),
    [],
    []
  );

  const handleClosePreserveDraft = () => {
    setError(null);
    closeTaskModal(false);
  };

  const handleSave = async () => {
    if (!draft.title.trim()) {
      setError('Judul tugas wajib diisi.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (draft.editingTaskId) {
        await updateTask(draft.editingTaskId, {
          title: draft.title.trim(),
          notes: draft.notes.trim(),
          due_date: draft.due_date || null,
          priority: draft.priority,
          category_id: draft.category_id || null,
        });
        addToast({ message: 'Tugas diperbarui.', tone: 'success' });
      } else {
        await createTask({
          title: draft.title.trim(),
          notes: draft.notes.trim(),
          due_date: draft.due_date || null,
          priority: draft.priority,
          category_id: draft.category_id || null,
        });
        addToast({ message: 'Tugas ditambahkan.', tone: 'success' });
      }
      closeTaskModal(true);
    } catch {
      setError('Gagal menyimpan tugas di penyimpanan lokal. Coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleSave();
  };

  const onTitleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleSave();
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={handleClosePreserveDraft}
      title={draft.editingTaskId ? 'Ubah tugas' : 'Tambah tugas'}
      description={
        draft.editingTaskId
          ? undefined
          : 'Tekan Enter di kolom judul untuk langsung menyimpan.'
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="task-title-input"
            className="block text-sm font-medium text-text-primary mb-1.5"
          >
            Judul tugas <span className="text-danger">*</span>
          </label>
          <input
            id="task-title-input"
            type="text"
            value={draft.title}
            onChange={(e) => {
              setError(null);
              updateDraft({ title: e.target.value });
            }}
            onKeyDown={onTitleKeyDown}
            placeholder="Contoh: Kerjakan 20 soal Bunpou Bab 4"
            className="w-full min-h-[44px] px-3.5 rounded-control bg-muted border border-border text-text-primary placeholder:text-text-muted"
          />
          {error && (
            <p className="mt-1.5 text-xs text-danger" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="task-due-input"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Tanggal jatuh tempo (opsional)
            </label>
            <input
              id="task-due-input"
              type="date"
              value={draft.due_date}
              onChange={(e) => updateDraft({ due_date: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-text-primary"
            />
          </div>

          <div>
            <label
              htmlFor="task-priority-input"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Prioritas
            </label>
            <select
              id="task-priority-input"
              value={draft.priority}
              onChange={(e) =>
                updateDraft({ priority: e.target.value as Priority })
              }
              className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-text-primary"
            >
              <option value="low">Rendah</option>
              <option value="medium">Sedang</option>
              <option value="high">Tinggi</option>
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="task-category-input"
            className="block text-xs font-medium text-text-secondary mb-1.5"
          >
            Kategori (opsional)
          </label>
          <select
            id="task-category-input"
            value={draft.category_id}
            onChange={(e) => updateDraft({ category_id: e.target.value })}
            className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-text-primary"
          >
            <option value="">Tanpa kategori</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="task-notes-input"
            className="block text-xs font-medium text-text-secondary mb-1.5"
          >
            Catatan (opsional)
          </label>
          <textarea
            id="task-notes-input"
            rows={2}
            value={draft.notes}
            onChange={(e) => updateDraft({ notes: e.target.value })}
            placeholder="Catatan tambahan atau materi Jepang…"
            className="w-full px-3.5 py-2.5 rounded-control bg-muted border border-border text-text-primary placeholder:text-text-muted resize-y"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <Button
            variant="secondary"
            onClick={handleClosePreserveDraft}
            disabled={saving}
          >
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving
              ? 'Menyimpan…'
              : draft.editingTaskId
              ? 'Simpan perubahan'
              : 'Tambah tugas'}
          </Button>
        </div>
      </form>
    </ModalSheet>
  );
}
