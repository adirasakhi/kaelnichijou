import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  CheckSquare,
  Edit3,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { db } from '@/db/database';
import {
  restoreTask,
  softDeleteTask,
  toggleTaskComplete,
} from '@/db/repositories';
import { formatIndonesianShortDate, toLocalDateString } from '@/domain/dateUtils';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import { CATEGORY_COLOR_META, CategoryIcon } from '@/ui/components/CategoryIcon';
import { EmptyState } from '@/ui/components/EmptyState';
import { JapaneseText } from '@/ui/components/JapaneseText';
import type { Priority, Task } from '@/types/models';
import { cn } from '@/utils/cn';

type TaskFilterTab = 'today' | 'upcoming' | 'all' | 'completed';

const FILTER_TABS: Array<{ key: TaskFilterTab; label: string }> = [
  { key: 'today', label: 'Hari ini' },
  { key: 'upcoming', label: 'Mendatang' },
  { key: 'all', label: 'Semua' },
  { key: 'completed', label: 'Selesai' },
];

const PRIORITY_BADGE: Record<Priority, { label: string; className: string }> = {
  high: {
    label: 'Tinggi',
    className: 'bg-danger-soft text-danger border-danger/30',
  },
  medium: {
    label: 'Sedang',
    className: 'bg-warning-soft text-warning border-warning/30',
  },
  low: {
    label: 'Rendah',
    className: 'bg-muted text-text-secondary border-border',
  },
};

export function TodoPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const openNewTaskModal = useAppStore((s) => s.openNewTaskModal);
  const openEditTaskModal = useAppStore((s) => s.openEditTaskModal);
  const addToast = useAppStore((s) => s.addToast);

  const [tab, setTab] = useState<TaskFilterTab>('all');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'' | Priority>('');

  const todayStr = toLocalDateString();

  useEffect(() => {
    if (searchParams.get('focus') === 'search') {
      const el = document.getElementById('todo-search-input');
      el?.focus();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const tasks = useLiveQuery(
    () => db.tasks.filter((t) => t.deleted_at === null).toArray(),
    [],
    []
  );
  const categories = useLiveQuery(
    () => db.categories.filter((c) => c.deleted_at === null).toArray(),
    [],
    []
  );
  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (tab === 'completed') {
          if (!t.completed) return false;
        } else {
          if (t.completed) return false;
          if (tab === 'today') {
            if (!t.due_date || t.due_date > todayStr) return false;
          } else if (tab === 'upcoming') {
            if (!t.due_date || t.due_date <= todayStr) return false;
          }
        }

        if (categoryFilter && t.category_id !== categoryFilter) return false;
        if (priorityFilter && t.priority !== priorityFilter) return false;

        if (q) {
          const hay = `${t.title} ${t.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (tab === 'completed') {
          return (b.completed_at ?? '').localeCompare(a.completed_at ?? '');
        }
        const aDue = a.due_date ?? '9999-12-31';
        const bDue = b.due_date ?? '9999-12-31';
        if (aDue !== bDue) return aDue.localeCompare(bDue);
        const rank = { high: 0, medium: 1, low: 2 };
        return rank[a.priority] - rank[b.priority];
      });
  }, [tasks, tab, search, categoryFilter, priorityFilter, todayStr]);

  const groupedSections = useMemo(() => {
    if (tab === 'completed') {
      return [{ key: 'done', title: 'Tugas selesai', items: filteredTasks }];
    }
    const overdue: Task[] = [];
    const dueToday: Task[] = [];
    const upcoming: Task[] = [];
    const undated: Task[] = [];

    for (const t of filteredTasks) {
      if (!t.due_date) undated.push(t);
      else if (t.due_date < todayStr) overdue.push(t);
      else if (t.due_date === todayStr) dueToday.push(t);
      else upcoming.push(t);
    }

    const groups: Array<{ key: string; title: string; items: Task[] }> = [];
    if (overdue.length) groups.push({ key: 'overdue', title: 'Terlewat', items: overdue });
    if (dueToday.length) groups.push({ key: 'today', title: 'Hari ini', items: dueToday });
    if (upcoming.length) groups.push({ key: 'upcoming', title: 'Mendatang', items: upcoming });
    if (undated.length) groups.push({ key: 'undated', title: 'Tanpa tenggat', items: undated });
    return groups;
  }, [filteredTasks, tab, todayStr]);

  const handleToggle = async (task: Task) => {
    const nextCompleted = !task.completed;
    await toggleTaskComplete(task.id, nextCompleted);
    addToast({
      message: nextCompleted
        ? `Tugas "${task.title}" selesai.`
        : `Tugas "${task.title}" dibuka kembali.`,
      tone: nextCompleted ? 'success' : 'neutral',
      actionLabel: 'Batalkan',
      onAction: async () => {
        await toggleTaskComplete(task.id, !nextCompleted);
      },
    });
  };

  const handleDelete = async (task: Task) => {
    await softDeleteTask(task.id);
    addToast({
      message: `Tugas "${task.title}" dihapus dari daftar.`,
      tone: 'neutral',
      actionLabel: 'Batalkan',
      onAction: async () => {
        await restoreTask(task.id);
      },
    });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-text-primary">
            To-do
          </h1>
          <p className="text-sm text-text-secondary">
            Catat tugas harian untuk belajar, kerja, maupun kegiatan pribadi.
          </p>
        </div>

        <Button onClick={() => openNewTaskModal()}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Tambah tugas</span>
        </Button>
      </header>

      {/* Filter Tabs + Search + Optional Category & Priority Filters */}
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="Filter status tugas"
          className="inline-flex flex-wrap gap-1.5 p-1 rounded-card bg-surface border border-border"
        >
          {FILTER_TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={cn(
                'min-h-[38px] px-3.5 rounded-control text-sm font-medium transition-colors',
                tab === item.key
                  ? 'bg-primary-soft text-text-primary border border-primary/40'
                  : 'text-text-secondary hover:text-text-primary border border-transparent'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-6 relative">
            <Search
              className="w-4 h-4 text-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="todo-search-input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul atau catatan tugas… (/)"
              aria-label="Cari tugas"
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-control bg-muted border border-border text-sm text-text-primary placeholder:text-text-muted"
            />
          </div>

          <div className="sm:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter kategori"
              className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm text-text-primary"
            >
              <option value="">Semua kategori</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as '' | Priority)}
              aria-label="Filter prioritas"
              className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border text-sm text-text-primary"
            >
              <option value="">Semua prioritas</option>
              <option value="high">Prioritas Tinggi</option>
              <option value="medium">Prioritas Sedang</option>
              <option value="low">Prioritas Rendah</option>
            </select>
          </div>
        </div>
      </div>

      {/* Task Groups */}
      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="w-5 h-5" />}
          title={
            search || categoryFilter || priorityFilter
              ? 'Tidak ada tugas yang cocok'
              : tab === 'completed'
              ? 'Belum ada tugas yang selesai'
              : 'Daftar tugas masih kosong'
          }
          description={
            search || categoryFilter || priorityFilter
              ? 'Coba ubah kata kunci pencarian atau reset filter untuk melihat tugas lainnya.'
              : 'Tambahkan tugas pertama agar langkah harianmu tercatat rapi.'
          }
          action={
            search || categoryFilter || priorityFilter ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('');
                  setPriorityFilter('');
                }}
              >
                Reset filter
              </Button>
            ) : (
              <Button onClick={() => openNewTaskModal()}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Tambah tugas</span>
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-5">
          {groupedSections.map((group) => (
            <section key={group.key} className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted px-1">
                {group.title} ({group.items.length})
              </h2>
              <div className="rounded-card border border-border bg-surface divide-y divide-border overflow-hidden">
                {group.items.map((task) => {
                  const cat = task.category_id ? catMap.get(task.category_id) : undefined;
                  const prio = PRIORITY_BADGE[task.priority];
                  const isOverdue =
                    !task.completed && task.due_date !== null && task.due_date < todayStr;

                  return (
                    <div
                      key={task.id}
                      className="px-4 py-3 flex items-start justify-between gap-3 hover-surface transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => void handleToggle(task)}
                          aria-label={
                            task.completed
                              ? `Buka kembali: ${task.title}`
                              : `Tandai selesai: ${task.title}`
                          }
                          className={cn(
                            'mt-0.5 w-6 h-6 min-w-[24px] min-h-[24px] rounded-md border flex items-center justify-center transition-colors shrink-0',
                            task.completed
                              ? 'bg-success border-success text-app'
                              : 'bg-muted border-border hover:border-primary'
                          )}
                        >
                          {task.completed && <Check className="w-4 h-4 stroke-[2.5]" />}
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <p
                            className={cn(
                              'text-sm sm:text-base font-medium break-words',
                              task.completed
                                ? 'line-through text-text-muted'
                                : 'text-text-primary'
                            )}
                          >
                            <JapaneseText text={task.title} />
                          </p>

                          {task.notes && (
                            <p className="text-xs sm:text-sm text-text-secondary break-words">
                              <JapaneseText text={task.notes} />
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span
                              className={cn(
                                'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border',
                                prio.className
                              )}
                            >
                              {prio.label}
                            </span>

                            {cat && (
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border',
                                  CATEGORY_COLOR_META[cat.color].badgeClass
                                )}
                              >
                                <CategoryIcon icon={cat.icon} className="w-3 h-3" />
                                <span>{cat.name}</span>
                              </span>
                            )}

                            {task.due_date && (
                              <span
                                className={cn(
                                  'text-xs tabular-nums',
                                  isOverdue
                                    ? 'text-danger font-medium'
                                    : 'text-text-secondary'
                                )}
                              >
                                {formatIndonesianShortDate(task.due_date)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            openEditTaskModal({
                              editingTaskId: task.id,
                              title: task.title,
                              notes: task.notes,
                              due_date: task.due_date ?? '',
                              priority: task.priority,
                              category_id: task.category_id ?? '',
                            })
                          }
                          aria-label={`Ubah tugas ${task.title}`}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary hover:bg-muted"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(task)}
                          aria-label={`Hapus tugas ${task.title}`}
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-danger hover:bg-danger-soft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
