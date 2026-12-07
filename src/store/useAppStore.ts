import { create } from 'zustand';
import type { AuthMode } from '@/services/authService';
import type { Priority, SyncStatus, ThemePreference } from '@/types/models';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

export interface TaskModalDraft {
  editingTaskId: string | null;
  title: string;
  notes: string;
  due_date: string;
  priority: Priority;
  category_id: string;
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const EMPTY_DRAFT: TaskModalDraft = {
  editingTaskId: null,
  title: '',
  notes: '',
  due_date: '',
  priority: 'medium',
  category_id: '',
};

export function applyThemePreference(pref: ThemePreference): 'dark' | 'light' {
  try {
    localStorage.setItem('kael-theme', pref);
  } catch {
    // Ignore storage restriction
  }

  const effective: 'dark' | 'light' =
    pref === 'system'
      ? typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark'
      : pref;

  if (typeof document !== 'undefined') {
    if (effective === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', effective === 'light' ? '#F5F7FC' : '#090D14');
    }
  }

  return effective;
}

function getInitialThemePref(): ThemePreference {
  try {
    const saved = localStorage.getItem('kael-theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

interface AppStoreState {
  theme: ThemePreference;
  effectiveTheme: 'dark' | 'light';
  setTheme: (pref: ThemePreference) => void;

  sidebarCollapsed: boolean;
  toggleSidebar: () => void;

  toasts: ToastItem[];
  addToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;

  syncStatus: SyncStatus;
  lastSyncAt: string | null;
  isSyncing: boolean;
  syncMessage: string | null;
  syncDiagnostic: string | null;
  setSyncInfo: (info: {
    status: SyncStatus;
    lastSyncAt?: string | null;
    isSyncing?: boolean;
    message?: string | null;
    diagnostic?: string | null;
  }) => void;

  // Quick-add / edit task modal with draft preservation on Esc
  taskModalOpen: boolean;
  taskDraft: TaskModalDraft;
  openNewTaskModal: (presetDueDate?: string) => void;
  openEditTaskModal: (draft: TaskModalDraft) => void;
  updateTaskDraft: (patch: Partial<TaskModalDraft>) => void;
  closeTaskModal: (clearDraft?: boolean) => void;

  // Auth lock gate state
  authChecked: boolean;
  isUnlocked: boolean;
  authMode: AuthMode;
  setAuthState: (state: {
    authChecked?: boolean;
    isUnlocked: boolean;
    authMode?: AuthMode;
  }) => void;
  lockApp: () => void;

  // PWA install & update prompt
  deferredInstallPrompt: BeforeInstallPromptEvent | null;
  setDeferredInstallPrompt: (ev: BeforeInstallPromptEvent | null) => void;
  swNeedRefresh: boolean;
  setSwNeedRefresh: (need: boolean) => void;
  applySwUpdate: (() => Promise<void>) | null;
  setApplySwUpdate: (fn: (() => Promise<void>) | null) => void;
}

const initialTheme = getInitialThemePref();

export const useAppStore = create<AppStoreState>((set, get) => ({
  theme: initialTheme,
  effectiveTheme: applyThemePreference(initialTheme),
  setTheme: (pref) => {
    const effective = applyThemePreference(pref);
    set({ theme: pref, effectiveTheme: effective });
  },

  sidebarCollapsed: false,
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  toasts: [],
  addToast: (toast) => {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    // Visible at least 6.5 seconds so users have plenty of time to read & undo
    setTimeout(() => {
      get().dismissToast(id);
    }, 6500);
    return id;
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  syncStatus: 'needs_code',
  lastSyncAt: null,
  isSyncing: false,
  syncMessage: null,
  syncDiagnostic: null,
  setSyncInfo: (info) =>
    set((s) => ({
      syncStatus: info.status,
      lastSyncAt: info.lastSyncAt !== undefined ? info.lastSyncAt : s.lastSyncAt,
      isSyncing: info.isSyncing !== undefined ? info.isSyncing : s.isSyncing,
      syncMessage: info.message !== undefined ? info.message : s.syncMessage,
      syncDiagnostic:
        info.diagnostic !== undefined ? info.diagnostic : s.syncDiagnostic,
    })),

  taskModalOpen: false,
  taskDraft: EMPTY_DRAFT,
  openNewTaskModal: (presetDueDate) =>
    set((s) => ({
      taskModalOpen: true,
      taskDraft: s.taskDraft.editingTaskId
        ? { ...EMPTY_DRAFT, due_date: presetDueDate ?? '' }
        : {
            ...s.taskDraft,
            due_date: presetDueDate ?? s.taskDraft.due_date,
          },
    })),
  openEditTaskModal: (draft) =>
    set({
      taskModalOpen: true,
      taskDraft: draft,
    }),
  updateTaskDraft: (patch) =>
    set((s) => ({ taskDraft: { ...s.taskDraft, ...patch } })),
  closeTaskModal: (clearDraft = false) =>
    set((s) => ({
      taskModalOpen: false,
      taskDraft: clearDraft ? EMPTY_DRAFT : s.taskDraft,
    })),

  authChecked: false,
  isUnlocked: false,
  authMode: 'local',
  setAuthState: (next) =>
    set((s) => ({
      authChecked: next.authChecked ?? s.authChecked,
      isUnlocked: next.isUnlocked,
      authMode: next.authMode ?? s.authMode,
    })),
  lockApp: () => set({ isUnlocked: false }),

  deferredInstallPrompt: null,
  setDeferredInstallPrompt: (ev) => set({ deferredInstallPrompt: ev }),
  swNeedRefresh: false,
  setSwNeedRefresh: (need) => set({ swNeedRefresh: need }),
  applySwUpdate: null,
  setApplySwUpdate: (fn) => set({ applySwUpdate: fn }),
}));
