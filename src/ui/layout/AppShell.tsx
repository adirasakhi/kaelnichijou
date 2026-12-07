import { useEffect, useRef, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  Home,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Rocket,
  Settings,
} from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { getActiveSettings } from '@/db/repositories';
import { lockSession } from '@/services/authService';
import { checkAndTriggerReminders } from '@/services/reminderService';
import { deriveCurrentSyncStatus, syncNow } from '@/sync/syncClient';
import { useAppStore, type BeforeInstallPromptEvent } from '@/store/useAppStore';
import { QuickTaskModal } from '@/ui/components/QuickTaskModal';
import { SyncStatusBadge } from '@/ui/components/StatusBadge';
import { ToastContainer } from '@/ui/components/ToastContainer';
import { cn } from '@/utils/cn';

const NAV_ITEMS = [
  { to: '/hari-ini', label: 'Hari Ini', icon: Home, shortcut: 'G H' },
  { to: '/todo', label: 'To-do', icon: CheckSquare, shortcut: 'G T' },
  { to: '/jadwal', label: 'Jadwal', icon: CalendarDays, shortcut: 'G J' },
  { to: '/airdrop', label: 'Airdrop', icon: Rocket, shortcut: 'G A' },
  { to: '/evaluasi', label: 'Evaluasi', icon: ClipboardCheck, shortcut: 'G E' },
  { to: '/statistik', label: 'Statistik', icon: BarChart3, shortcut: 'G S' },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings, shortcut: 'G P' },
];

const MOBILE_BOTTOM_ITEMS = [
  { to: '/hari-ini', label: 'Hari Ini', icon: Home },
  { to: '/todo', label: 'To-do', icon: CheckSquare },
  { to: '/jadwal', label: 'Jadwal', icon: CalendarDays },
  { to: '/statistik', label: 'Statistik', icon: BarChart3 },
];

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();

  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const isSyncing = useAppStore((s) => s.isSyncing);
  const setSyncInfo = useAppStore((s) => s.setSyncInfo);
  const openNewTaskModal = useAppStore((s) => s.openNewTaskModal);
  const setTheme = useAppStore((s) => s.setTheme);
  const setDeferredInstallPrompt = useAppStore((s) => s.setDeferredInstallPrompt);
  const setSwNeedRefresh = useAppStore((s) => s.setSwNeedRefresh);
  const setApplySwUpdate = useAppStore((s) => s.setApplySwUpdate);
  const lockApp = useAppStore((s) => s.lockApp);

  const gPrefixRef = useRef<number>(0);

  // Register Service Worker in prompt mode (never interrupts typing)
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    setSwNeedRefresh(needRefresh);
    setApplySwUpdate(async () => {
      await updateServiceWorker(true);
    });
  }, [needRefresh, updateServiceWorker, setSwNeedRefresh, setApplySwUpdate]);

  // Initialize theme, sync status, PWA install prompt, online listeners, and reminder loop
  useEffect(() => {
    let mounted = true;

    const boot = async () => {
      const settings = await getActiveSettings();
      if (!mounted) return;
      setTheme(settings.theme);

      const initialSync = await deriveCurrentSyncStatus();
      if (!mounted) return;
      setSyncInfo({
        status: initialSync.status,
        lastSyncAt: initialSync.lastSyncAt,
      });

      if (initialSync.status === 'pending' || initialSync.status === 'synced') {
        const res = await syncNow();
        if (mounted) {
          setSyncInfo({
            status: res.status,
            lastSyncAt: res.lastSyncAt,
            message: res.message,
            diagnostic: res.diagnostic ?? null,
          });
        }
      }

      void checkAndTriggerReminders();
    };

    void boot();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const onOnline = async () => {
      const cur = await deriveCurrentSyncStatus();
      setSyncInfo({ status: cur.status, lastSyncAt: cur.lastSyncAt });
      if (cur.status === 'pending' || cur.status === 'synced') {
        setSyncInfo({ status: cur.status, isSyncing: true });
        const res = await syncNow();
        setSyncInfo({
          status: res.status,
          lastSyncAt: res.lastSyncAt,
          isSyncing: false,
          message: res.message,
          diagnostic: res.diagnostic ?? null,
        });
      }
    };

    const onOffline = () => {
      setSyncInfo({ status: 'offline' });
    };

    const media = window.matchMedia('(prefers-color-scheme: light)');
    const onSchemeChange = () => {
      const curPref = useAppStore.getState().theme;
      if (curPref === 'system') {
        setTheme('system');
      }
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    media.addEventListener('change', onSchemeChange);

    const reminderTimer = window.setInterval(() => {
      void checkAndTriggerReminders();
    }, 30_000);

    return () => {
      mounted = false;
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      media.removeEventListener('change', onSchemeChange);
      window.clearInterval(reminderTimer);
    };
  }, [setDeferredInstallPrompt, setSyncInfo, setTheme]);

  // Global keyboard shortcuts (disabled while typing in inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      const now = Date.now();

      if (gPrefixRef.current && now - gPrefixRef.current < 1200) {
        gPrefixRef.current = 0;
        const routes: Record<string, string> = {
          h: '/hari-ini',
          t: '/todo',
          j: '/jadwal',
          a: '/airdrop',
          e: '/evaluasi',
          s: '/statistik',
          p: '/pengaturan',
        };
        if (routes[key]) {
          e.preventDefault();
          navigate(routes[key]);
          return;
        }
      }

      if (key === 'g') {
        gPrefixRef.current = now;
        return;
      }

      if (key === 'n') {
        e.preventDefault();
        openNewTaskModal();
        return;
      }

      if (key === '/') {
        e.preventDefault();
        const searchEl = document.getElementById('todo-search-input');
        if (searchEl) {
          searchEl.focus();
        } else {
          navigate('/todo?focus=search');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, openNewTaskModal]);

  return (
    <div className="min-h-[100dvh] bg-app text-text-primary flex flex-col sm:flex-row">
      {/* Skip link for keyboard & screen reader users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-control focus:bg-primary-btn focus:text-primary-fg focus:font-medium"
      >
        Lewati ke konten
      </a>

      {/* Tablet & Desktop Left Sidebar */}
      <aside
        aria-label="Navigasi utama"
        className={cn(
          'hidden sm:flex flex-col shrink-0 border-r border-border bg-surface sticky top-0 h-[100dvh] transition-[width] duration-150',
          sidebarCollapsed ? 'w-[72px]' : 'w-[72px] lg:w-[240px]'
        )}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 h-16 border-b border-border">
          <NavLink
            to="/hari-ini"
            className="flex items-center gap-2.5 min-w-0 rounded-control py-1"
            aria-label="KaelNichijou Beranda"
          >
            <img
              src="/favicon.svg"
              alt=""
              className="w-8 h-8 rounded-lg shrink-0"
              aria-hidden="true"
            />
            <span
              className={cn(
                'font-bold text-base tracking-tight text-text-primary truncate',
                sidebarCollapsed ? 'hidden' : 'hidden lg:inline'
              )}
            >
              KaelNichijou
            </span>
          </NavLink>

          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="hidden lg:inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-control text-text-secondary hover:text-text-primary hover:bg-muted"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                aria-label={item.label}
                className={({ isActive }) =>
                  cn(
                    'group relative flex items-center gap-3 min-h-[44px] px-3 rounded-control text-sm font-medium transition-colors duration-100',
                    isActive
                      ? 'bg-primary-soft text-text-primary border border-primary/40 shadow-[0_0_16px_-6px_rgba(139,92,246,0.45)]'
                      : 'text-text-secondary hover:text-text-primary hover:bg-muted border border-transparent'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        'w-5 h-5 shrink-0',
                        isActive ? 'text-primary-hover' : 'text-text-secondary group-hover:text-text-primary'
                      )}
                      aria-hidden="true"
                    />
                    <span
                      className={cn(
                        'truncate',
                        sidebarCollapsed ? 'hidden' : 'hidden lg:inline'
                      )}
                    >
                      {item.label}
                    </span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-primary"
                      />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-border space-y-2">
          <button
            type="button"
            onClick={() => openNewTaskModal()}
            aria-label="Tambah tugas cepat"
            title="Tambah tugas cepat (N)"
            className={cn(
              'w-full min-h-[44px] rounded-control bg-primary-btn text-primary-fg hover:bg-primary-btn-hover font-medium text-sm flex items-center justify-center gap-2 transition-colors',
              sidebarCollapsed ? 'px-0' : 'px-3'
            )}
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className={cn(sidebarCollapsed ? 'hidden' : 'hidden lg:inline')}>
              Tambah tugas
            </span>
          </button>

          <div
            className={cn(
              'flex items-center justify-between gap-2 pt-1',
              sidebarCollapsed ? 'lg:flex-col lg:justify-center' : 'lg:justify-between'
            )}
          >
            <NavLink to="/pengaturan" className="rounded-full" title="Status sinkronisasi">
              <SyncStatusBadge
                status={syncStatus}
                isSyncing={isSyncing}
                compact={sidebarCollapsed}
              />
            </NavLink>
            <button
              type="button"
              onClick={() => {
                lockSession();
                lockApp();
              }}
              aria-label="Kunci aplikasi"
              title="Kunci / Keluar"
              className="min-h-[36px] min-w-[36px] px-2 inline-flex items-center justify-center gap-1.5 rounded-control text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-muted"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className={cn(sidebarCollapsed ? 'hidden' : 'hidden lg:inline')}>
                Kunci
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Compact Top Header */}
        <header className="sm:hidden sticky top-0 z-30 bg-surface/95 backdrop-blur border-b border-border px-4 h-14 flex items-center justify-between gap-2 safe-top">
          <NavLink to="/hari-ini" className="flex items-center gap-2 min-w-0">
            <img src="/favicon.svg" alt="" className="w-7 h-7 rounded-md shrink-0" />
            <span className="font-bold text-base tracking-tight truncate">
              KaelNichijou
            </span>
          </NavLink>

          <div className="flex items-center gap-1">
            <NavLink
              to="/airdrop"
              aria-label="Buka Airdrop"
              className={cn(
                'min-h-[40px] px-2.5 rounded-control text-xs font-medium inline-flex items-center gap-1 border',
                location.pathname.startsWith('/airdrop')
                  ? 'bg-primary-soft border-primary/40 text-text-primary'
                  : 'bg-muted border-border text-text-secondary'
              )}
            >
              <Rocket className="w-4 h-4 text-neon-cyan" aria-hidden="true" />
              <span>Airdrop</span>
            </NavLink>
            <NavLink
              to="/evaluasi"
              aria-label="Buka Evaluasi"
              className={cn(
                'min-h-[40px] px-2.5 rounded-control text-xs font-medium inline-flex items-center gap-1 border',
                location.pathname.startsWith('/evaluasi')
                  ? 'bg-primary-soft border-primary/40 text-text-primary'
                  : 'bg-muted border-border text-text-secondary'
              )}
            >
              <ClipboardCheck className="w-4 h-4 text-primary-hover" aria-hidden="true" />
              <span>Evaluasi</span>
            </NavLink>
            <NavLink
              to="/pengaturan"
              aria-label="Pengaturan"
              className={cn(
                'min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-control border',
                location.pathname.startsWith('/pengaturan')
                  ? 'bg-primary-soft border-primary/40 text-text-primary'
                  : 'bg-muted border-border text-text-secondary'
              )}
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </NavLink>
          </div>
        </header>

        {/* Page Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-5 lg:px-6 pt-5 pb-28 sm:pb-8 focus:outline-none"
        >
          {children}
        </main>
      </div>

      {/* Mobile Floating Action Button (Quick-Add Task) */}
      <button
        type="button"
        onClick={() => openNewTaskModal()}
        aria-label="Tambah tugas cepat"
        className="sm:hidden fixed right-4 bottom-[76px] z-30 min-h-[52px] min-w-[52px] rounded-full bg-primary-btn text-primary-fg shadow-lg border border-primary-hover/40 flex items-center justify-center active:scale-95 transition-transform safe-bottom"
      >
        <Plus className="w-6 h-6" aria-hidden="true" />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi bawah"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-surface/95 backdrop-blur border-t border-border safe-bottom"
      >
        <div className="grid grid-cols-4 h-16">
          {MOBILE_BOTTOM_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                    isActive ? 'text-primary-hover' : 'text-text-secondary'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn('w-5 h-5', isActive && 'text-primary-hover')}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <QuickTaskModal />
      <ToastContainer />
    </div>
  );
}
