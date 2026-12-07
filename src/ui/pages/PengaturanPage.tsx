import { useEffect, useState, type ChangeEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  Keyboard,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { db } from '@/db/database';
import {
  saveCategory,
  softDeleteCategory,
  updateSettings,
} from '@/db/repositories';
import { formatLocalDateTime, toLocalDateString } from '@/domain/dateUtils';
import {
  buildEvaluationsCsv,
  buildExportPayload,
  importPayloadToDb,
  validateImportPayload,
  type KaelExportPayload,
} from '@/domain/exportImport';
import { evaluateAccessCodeStrength } from '@/domain/syncEngine';
import { changeLocalLockCode, lockSession } from '@/services/authService';
import {
  getNotificationPermission,
  isNotificationSupported,
  showAppNotification,
} from '@/services/reminderService';
import {
  deriveCurrentSyncStatus,
  disconnectSync,
  isCloudSyncConfigured,
  setupAccessCode,
  syncNow,
} from '@/sync/syncClient';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import {
  CATEGORY_COLOR_META,
  CATEGORY_ICON_OPTIONS,
  CategoryIcon,
} from '@/ui/components/CategoryIcon';
import { ModalSheet } from '@/ui/components/ModalSheet';
import { SyncStatusBadge } from '@/ui/components/StatusBadge';
import type {
  CategoryColorKey,
  CategoryIconKey,
  ThemePreference,
} from '@/types/models';
import { cn } from '@/utils/cn';

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function PengaturanPage() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const addToast = useAppStore((s) => s.addToast);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const lastSyncAt = useAppStore((s) => s.lastSyncAt);
  const isSyncing = useAppStore((s) => s.isSyncing);
  const syncMessage = useAppStore((s) => s.syncMessage);
  const syncDiagnostic = useAppStore((s) => s.syncDiagnostic);
  const setSyncInfo = useAppStore((s) => s.setSyncInfo);
  const deferredInstallPrompt = useAppStore((s) => s.deferredInstallPrompt);
  const setDeferredInstallPrompt = useAppStore((s) => s.setDeferredInstallPrompt);
  const authMode = useAppStore((s) => s.authMode);
  const lockApp = useAppStore((s) => s.lockApp);

  const settings = useLiveQuery(
    () => db.settings.filter((s) => s.deleted_at === null).first(),
    []
  );
  const categories = useLiveQuery(
    () => db.categories.filter((c) => c.deleted_at === null).toArray(),
    [],
    []
  );
  const localMeta = useLiveQuery(() => db.localMeta.get('singleton'), []);

  // Storage persistence status
  const [persistedStorage, setPersistedStorage] = useState<boolean | null>(null);
  useEffect(() => {
    if (navigator.storage && 'persisted' in navigator.storage) {
      void navigator.storage.persisted().then(setPersistedStorage).catch(() => null);
    }
  }, []);

  // Notification permission state
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const isStandalone =
    typeof window !== 'undefined' &&
    window.matchMedia('(display-mode: standalone)').matches;

  // Category creation state
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState<CategoryColorKey>('violet');
  const [newCatIcon, setNewCatIcon] = useState<CategoryIconKey>('book');
  const [newCatCounted, setNewCatCounted] = useState(true);

  // Sync access code modal / state
  const [codeMode, setCodeMode] = useState<'create' | 'join' | null>(null);
  const [rawAccessCode, setRawAccessCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);

  // Import JSON confirmation modal
  const [pendingImport, setPendingImport] = useState<KaelExportPayload | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Lock & change local login access code modal
  const [changeLockOpen, setChangeLockOpen] = useState(false);
  const [curLockCode, setCurLockCode] = useState('');
  const [newLockCode, setNewLockCode] = useState('');
  const [lockChangeError, setLockChangeError] = useState<string | null>(null);

  const codeStrength = evaluateAccessCodeStrength(rawAccessCode);

  const handleToggleReminder = async (enabled: boolean) => {
    if (!enabled) {
      await updateSettings({ reminder_enabled: false });
      return;
    }
    if (!isNotificationSupported()) {
      addToast({
        message: 'Browser ini belum mendukung notifikasi.',
        tone: 'warning',
      });
      return;
    }
    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm !== 'granted') {
        addToast({
          message: 'Izin notifikasi belum diberikan. Kamu bisa mengaktifkannya lagi dari pengaturan browser.',
          tone: 'warning',
        });
        return;
      }
    } else if (Notification.permission === 'denied') {
      setNotifPerm('denied');
      addToast({
        message: 'Notifikasi diblokir oleh browser. Izinkan notifikasi untuk situs ini di pengaturan browser.',
        tone: 'warning',
      });
      return;
    }
    await updateSettings({ reminder_enabled: true });
    addToast({ message: 'Pengingat evaluasi malam diaktifkan.', tone: 'success' });
  };

  const handleSaveAccessCode = async () => {
    if (!rawAccessCode.trim()) return;
    await setupAccessCode(rawAccessCode);
    setRawAccessCode('');
    setShowCode(false);
    setCodeMode(null);

    const cur = await deriveCurrentSyncStatus();
    setSyncInfo({ status: cur.status, lastSyncAt: cur.lastSyncAt, isSyncing: true });
    const res = await syncNow();
    setSyncInfo({
      status: res.status,
      lastSyncAt: res.lastSyncAt,
      isSyncing: false,
      message: res.message,
      diagnostic: res.diagnostic ?? null,
    });
    addToast({
      message:
        res.status === 'synced'
          ? 'Kode akses tersimpan dan data berhasil disinkronkan.'
          : 'Kode akses tersimpan di perangkat ini.',
      tone: 'success',
    });
  };

  const handleManualSync = async () => {
    setSyncInfo({
      status: syncStatus,
      isSyncing: true,
      message: null,
      diagnostic: null,
    });
    const res = await syncNow();
    setSyncInfo({
      status: res.status,
      lastSyncAt: res.lastSyncAt,
      isSyncing: false,
      message: res.message,
      diagnostic: res.diagnostic ?? null,
    });
    if (res.status === 'synced') {
      addToast({ message: 'Sinkronisasi selesai.', tone: 'success' });
    }
  };

  const handleExportJson = async () => {
    const payload = await buildExportPayload(db);
    const filename = `kaelnichijou-backup-${toLocalDateString()}.json`;
    downloadFile(JSON.stringify(payload, null, 2), filename, 'application/json');
    addToast({ message: `Backup JSON diekspor (${filename}).`, tone: 'success' });
  };

  const handleExportCsv = async () => {
    const logs = await db.slotLogs.filter((l) => l.deleted_at === null).toArray();
    const csv = buildEvaluationsCsv(logs, categories);
    const filename = `kaelnichijou-evaluasi-${toLocalDateString()}.csv`;
    downloadFile(csv, filename, 'text/csv;charset=utf-8');
    addToast({ message: `Data evaluasi CSV diekspor (${filename}).`, tone: 'success' });
  };

  const handleImportFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const result = validateImportPayload(text);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    setPendingImport(result.payload);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <header>
        <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-text-primary">
          Pengaturan
        </h1>
        <p className="text-sm text-text-secondary">
          Atur tampilan, pengingat, kategori, sinkronisasi, dan cadangan data lokal.
        </p>
      </header>

      {/* 1. TAMPILAN */}
      <section className="rounded-card border border-border bg-surface p-5 space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Tampilan</h2>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['dark', 'Gelap'],
              ['light', 'Terang'],
              ['system', 'Ikuti sistem'],
            ] as Array<[ThemePreference, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={theme === key}
              onClick={async () => {
                setTheme(key);
                await updateSettings({ theme: key });
              }}
              className={cn(
                'min-h-[44px] px-3 rounded-control border text-sm font-medium transition-colors',
                theme === key
                  ? 'bg-primary-soft border-primary text-text-primary'
                  : 'bg-muted border-border text-text-secondary hover:text-text-primary'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* 1B. KUNCI & LOGIN KODE AKSES */}
      <section className="rounded-card border border-border bg-surface p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-text-primary flex items-center gap-2">
              <Lock className="w-4 h-4 text-primary-hover" aria-hidden="true" />
              <span>Kunci &amp; Login Kode Akses</span>
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              {authMode === 'env'
                ? 'Kode akses login sedang memakai konfigurasi .env (VITE_ACCESS_CODE / VITE_ACCESS_CODE_HASH). Sesi tetap masuk sampai kamu mengunci aplikasi.'
                : 'Aplikasi dilindungi kode akses lokal di perangkat ini. Sesi tetap masuk sampai kamu klik kunci.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              lockSession();
              lockApp();
            }}
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span>Kunci / Keluar sekarang</span>
          </Button>
          {authMode !== 'env' && (
            <Button
              variant="tertiary"
              onClick={() => {
                setCurLockCode('');
                setNewLockCode('');
                setLockChangeError(null);
                setChangeLockOpen(true);
              }}
            >
              Ubah kode akses login
            </Button>
          )}
        </div>
      </section>

      {/* 2. PENGINGAT & STREAK */}
      <section className="rounded-card border border-border bg-surface p-5 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-neon-cyan" aria-hidden="true" />
            <h2 className="text-base font-semibold text-text-primary">
              Pengingat & Ambang Streak
            </h2>
          </div>
          <p className="text-xs text-text-secondary">
            Saat kamu menyalakan pengingat, browser akan meminta izin notifikasi. Teks pengingat selalu netral dan tidak menampilkan catatan pribadimu.
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-text-primary">
                Pengingat evaluasi malam
              </p>
              <p className="text-xs text-text-secondary">
                {notifPerm === 'unsupported'
                  ? 'Browser ini tidak mendukung Web Notification.'
                  : 'Paling andal saat aplikasi dibuka atau terpasang ke layar utama. Pada sebagian browser HP, notifikasi bisa tertunda saat aplikasi ditutup penuh.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings?.reminder_enabled)}
              onClick={() => void handleToggleReminder(!settings?.reminder_enabled)}
              className={cn(
                'min-h-[40px] px-4 rounded-control border text-sm font-medium transition-colors',
                settings?.reminder_enabled
                  ? 'bg-success-soft border-success/40 text-success'
                  : 'bg-muted border-border text-text-secondary'
              )}
            >
              {settings?.reminder_enabled ? 'Aktif' : 'Nonaktif'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="reminder-time-input"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Jam pengingat evaluasi
              </label>
              <input
                id="reminder-time-input"
                type="time"
                value={settings?.reminder_time ?? '21:00'}
                onChange={(e) =>
                  void updateSettings({ reminder_time: e.target.value })
                }
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border font-mono text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="streak-threshold-input"
                className="block text-xs font-medium text-text-secondary mb-1"
              >
                Ambang selesai untuk streak (%)
              </label>
              <input
                id="streak-threshold-input"
                type="number"
                min={10}
                max={100}
                step={5}
                value={settings?.streak_threshold ?? 70}
                onChange={(e) =>
                  void updateSettings({
                    streak_threshold: Math.max(
                      10,
                      Math.min(100, Number(e.target.value) || 70)
                    ),
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-control bg-muted border border-border font-mono text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
            <label className="inline-flex items-center gap-2.5 text-sm text-text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings?.slot_reminder_enabled)}
                onChange={(e) =>
                  void updateSettings({ slot_reminder_enabled: e.target.checked })
                }
                className="w-4 h-4 accent-primary"
              />
              <span>Ingatkan 5 menit sebelum slot jadwal dimulai (saat app terbuka)</span>
            </label>

            {notifPerm === 'granted' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  void showAppNotification(
                    'KaelNichijou',
                    'Saatnya mengisi evaluasi hari ini',
                    '/evaluasi'
                  )
                }
              >
                Uji notifikasi
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* 3. MANAJEMEN KATEGORI */}
      <section className="rounded-card border border-border bg-surface p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-text-primary">Kategori</h2>
          <p className="text-xs text-text-secondary">
            Kategori yang tidak dihitung ke statistik (misal Istirahat) tetap bisa dievaluasi tanpa memengaruhi persentase selesai.
          </p>
        </div>

        <ul className="divide-y divide-border rounded-control border border-border bg-muted/40">
          {categories.map((cat) => (
            <li
              key={cat.id}
              className="px-3.5 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={cn(
                    'w-7 h-7 rounded-md border flex items-center justify-center shrink-0',
                    CATEGORY_COLOR_META[cat.color].badgeClass
                  )}
                >
                  <CategoryIcon icon={cat.icon} className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text-primary truncate">
                    {cat.name}
                  </p>
                  <p className="text-[11px] text-text-secondary">
                    {cat.counts_toward_stats
                      ? 'Dihitung ke statistik'
                      : 'Tidak dihitung ke statistik'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await softDeleteCategory(cat.id);
                  addToast({
                    message: `Kategori "${cat.name}" dihapus.`,
                    tone: 'neutral',
                  });
                }}
                aria-label={`Hapus kategori ${cat.name}`}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-danger hover:bg-danger-soft"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end pt-1">
          <div className="sm:col-span-4">
            <label
              htmlFor="new-cat-name"
              className="block text-xs text-text-secondary mb-1"
            >
              Nama kategori baru
            </label>
            <input
              id="new-cat-name"
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Contoh: Olahraga"
              className="w-full min-h-[42px] px-3 rounded-control bg-muted border border-border text-sm"
            />
          </div>
          <div className="sm:col-span-3">
            <label
              htmlFor="new-cat-color"
              className="block text-xs text-text-secondary mb-1"
            >
              Warna
            </label>
            <select
              id="new-cat-color"
              value={newCatColor}
              onChange={(e) => setNewCatColor(e.target.value as CategoryColorKey)}
              className="w-full min-h-[42px] px-2.5 rounded-control bg-muted border border-border text-sm"
            >
              {Object.entries(CATEGORY_COLOR_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label
              htmlFor="new-cat-icon"
              className="block text-xs text-text-secondary mb-1"
            >
              Ikon
            </label>
            <select
              id="new-cat-icon"
              value={newCatIcon}
              onChange={(e) => setNewCatIcon(e.target.value as CategoryIconKey)}
              className="w-full min-h-[42px] px-2.5 rounded-control bg-muted border border-border text-sm"
            >
              {CATEGORY_ICON_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <Button
              variant="secondary"
              className="w-full"
              disabled={!newCatName.trim()}
              onClick={async () => {
                await saveCategory({
                  name: newCatName.trim(),
                  color: newCatColor,
                  icon: newCatIcon,
                  counts_toward_stats: newCatCounted,
                });
                setNewCatName('');
                addToast({ message: 'Kategori ditambahkan.', tone: 'success' });
              }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Tambah</span>
            </Button>
          </div>
          <label className="sm:col-span-12 inline-flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={newCatCounted}
              onChange={(e) => setNewCatCounted(e.target.checked)}
              className="w-4 h-4 accent-primary"
            />
            <span>Hitung kategori ini ke persentase selesai & statistik</span>
          </label>
        </div>
      </section>

      {/* 4. SINKRONISASI OPSIONAL DENGAN KODE AKSES */}
      <section className="rounded-card border border-border bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-text-primary">
              Sync dengan kode akses (opsional)
            </h2>
            <p className="text-xs text-text-secondary">
              Sinkronisasi opsional memakai internet untuk menyimpan salinan data di layanan cloud yang dilindungi kode aksesmu. Tanpa sync, semua data tetap aman di perangkat ini.
            </p>
          </div>
          <SyncStatusBadge status={syncStatus} isSyncing={isSyncing} />
        </div>

        {!isCloudSyncConfigured() && (
          <p className="text-xs text-text-secondary rounded-control border border-border bg-muted px-3 py-2">
            Catatan: variabel server Supabase (<code>VITE_SUPABASE_URL</code>) belum diatur pada build ini. Kamu tetap bisa menyiapkan kode akses atau memakai Ekspor/Impor JSON kapan saja.
          </p>
        )}

        {syncMessage && (
          <div className="text-xs text-warning rounded-control border border-warning/30 bg-warning-soft px-3 py-2 space-y-1.5">
            <p>{syncMessage}</p>
            {syncDiagnostic && (
              <details className="text-[11px] opacity-90">
                <summary className="cursor-pointer font-medium select-none">
                  Lihat detail diagnostik
                </summary>
                <p className="mt-1 font-mono break-words">{syncDiagnostic}</p>
              </details>
            )}
          </div>
        )}

        {localMeta?.sync_enabled ? (
          <div className="space-y-3 pt-1">
            <p className="text-xs text-text-secondary tabular-nums">
              Sync terakhir:{' '}
              <span className="text-text-primary font-medium">
                {lastSyncAt ? formatLocalDateTime(lastSyncAt) : 'Belum pernah tersinkron'}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void handleManualSync()} disabled={isSyncing}>
                <RefreshCw
                  className={cn('w-4 h-4', isSyncing && 'animate-spin')}
                  aria-hidden="true"
                />
                <span>Sync sekarang</span>
              </Button>
              <Button
                variant="destructive"
                onClick={() => setConfirmDisconnectOpen(true)}
              >
                Putuskan sync di perangkat ini
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setCodeMode('create')}>Buat kode akses</Button>
            <Button variant="secondary" onClick={() => setCodeMode('join')}>
              Masukkan kode akses
            </Button>
          </div>
        )}
      </section>

      {/* 5. PASANG APLIKASI (PWA) */}
      <section className="rounded-card border border-border bg-surface p-5 space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Pasang aplikasi</h2>
        {isStandalone ? (
          <p className="text-sm text-success">
            KaelNichijou sudah terpasang dan berjalan sebagai aplikasi mandiri.
          </p>
        ) : deferredInstallPrompt ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-secondary">
              Pasang KaelNichijou agar dapat dibuka langsung dari desktop atau layar utama HP tanpa bilah browser.
            </p>
            <Button
              onClick={async () => {
                await deferredInstallPrompt.prompt();
                await deferredInstallPrompt.userChoice;
                setDeferredInstallPrompt(null);
              }}
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Pasang aplikasi</span>
            </Button>
          </div>
        ) : (
          <div className="text-xs sm:text-sm text-text-secondary space-y-1.5">
            <p>
              Untuk memasang di iPhone/iPad (Safari): ketuk ikon <strong>Bagikan</strong> lalu pilih{' '}
              <strong>Tambahkan ke Layar Utama</strong>.
            </p>
            <p>
              Di Chrome/Edge desktop atau Android: buka menu browser lalu pilih{' '}
              <strong>Instal aplikasi / Tambahkan ke layar utama</strong>.
            </p>
          </div>
        )}
      </section>

      {/* 6. EKSPOR, IMPOR & KEAMANAN PENYIMPANAN */}
      <section className="rounded-card border border-border bg-surface p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-text-primary">
              Cadangan & Ekspor Data
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Backup JSON mencakup seluruh tugas, template, rencana, hari libur, evaluasi, kategori, dan pengaturan. Menghapus data situs di browser akan menghapus data lokal jika belum diekspor atau disinkronkan.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void handleExportJson()}>
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Ekspor JSON</span>
          </Button>
          <Button variant="secondary" onClick={() => void handleExportCsv()}>
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Ekspor CSV evaluasi</span>
          </Button>

          <label className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-control bg-surface border border-border hover:bg-raised text-sm font-medium text-text-primary cursor-pointer">
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Impor JSON</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFileSelect(e)}
              className="sr-only"
            />
          </label>
        </div>

        {importError && (
          <p role="alert" className="text-xs text-danger">
            {importError}
          </p>
        )}

        <div className="rounded-control border border-border bg-muted/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-neon-cyan shrink-0" aria-hidden="true" />
            <span>
              Penyimpanan persisten browser:{' '}
              <strong className="text-text-primary">
                {persistedStorage === true
                  ? 'Aktif (dilindungi dari pembersihan otomatis)'
                  : persistedStorage === false
                  ? 'Standar (disarankan ekspor JSON berkala)'
                  : 'Tidak tersedia di browser ini'}
              </strong>
            </span>
          </span>
          {persistedStorage === false && navigator.storage?.persist && (
            <button
              type="button"
              onClick={async () => {
                const granted = await navigator.storage.persist();
                setPersistedStorage(granted);
              }}
              className="text-primary-hover font-medium hover:underline"
            >
              Minta izin persisten
            </button>
          )}
        </div>
      </section>

      {/* 7. PINTASAN KEYBOARD & TENTANG */}
      <section className="rounded-card border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Keyboard className="w-4 h-4 text-primary-hover" aria-hidden="true" />
          <h2 className="text-base font-semibold text-text-primary">
            Pintasan Keyboard (Desktop)
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-text-secondary">
          <p>
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-text-primary">
              N
            </kbd>{' '}
            Tambah tugas cepat
          </p>
          <p>
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-text-primary">
              /
            </kbd>{' '}
            Fokus kolom cari To-do
          </p>
          <p>
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-text-primary">
              G
            </kbd>{' '}
            lalu{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-border font-mono text-text-primary">
              H / T / J / A / E / S / P
            </kbd>{' '}
            Buka halaman
          </p>
        </div>

        <div className="pt-3 border-t border-border text-xs text-text-secondary space-y-1">
          <p className="font-semibold text-text-primary">KaelNichijou (日常) v1.0</p>
          <p>Rancang harimu. Jalani prosesnya. Pahami progresmu.</p>
          <p>Offline-first, tanpa pelacakan pihak ketiga, dan seluruh data tetap milikmu.</p>
        </div>
      </section>

      {/* MODAL: SETUP / JOIN ACCESS CODE */}
      <ModalSheet
        open={codeMode !== null}
        onClose={() => {
          setCodeMode(null);
          setRawAccessCode('');
          setShowCode(false);
        }}
        title={codeMode === 'create' ? 'Buat kode akses' : 'Masukkan kode akses'}
        description="Gunakan kode akses yang sama di laptop dan HP untuk menyinkronkan data."
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="access-code-input"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Kode akses
            </label>
            <div className="relative">
              <input
                id="access-code-input"
                type={showCode ? 'text' : 'password'}
                value={rawAccessCode}
                onChange={(e) => setRawAccessCode(e.target.value)}
                placeholder="Contoh: kopi malam belajar kanji"
                autoComplete="off"
                className="w-full min-h-[44px] pl-3.5 pr-12 rounded-control bg-muted border border-border text-sm"
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                aria-label={showCode ? 'Sembunyikan kode akses' : 'Tampilkan kode akses'}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary"
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {rawAccessCode.trim().length > 0 && (
              <div className="mt-2 space-y-1">
                <p className="text-xs text-text-secondary">
                  Kekuatan kode:{' '}
                  <strong
                    className={cn(
                      codeStrength.level === 'strong'
                        ? 'text-success'
                        : codeStrength.level === 'moderate'
                        ? 'text-info'
                        : 'text-warning'
                    )}
                  >
                    {codeStrength.label}
                  </strong>
                </p>
                {codeStrength.warning && (
                  <p className="text-xs text-warning">{codeStrength.warning}</p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-control border border-border bg-muted p-3 text-xs text-text-secondary space-y-1">
            <p className="font-medium text-text-primary inline-flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-warning" aria-hidden="true" />
              Penting diketahui
            </p>
            <p>
              Kode akses tidak memakai email sehingga <strong>tidak dapat di-reset jika lupa</strong>. Jika kode hilang, data tetap aman di perangkat yang sudah memilikinya dan dapat dipulihkan lewat ekspor JSON.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button
              variant="secondary"
              onClick={() => {
                setCodeMode(null);
                setRawAccessCode('');
              }}
            >
              Batal
            </Button>
            <Button
              disabled={!rawAccessCode.trim()}
              onClick={() => void handleSaveAccessCode()}
            >
              Simpan kode akses
            </Button>
          </div>
        </div>
      </ModalSheet>

      {/* MODAL: DISCONNECT SYNC */}
      <ModalSheet
        open={confirmDisconnectOpen}
        onClose={() => setConfirmDisconnectOpen(false)}
        title="Putuskan sync di perangkat ini?"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            Sinkronisasi otomatis akan dihentikan di perangkat ini. Seluruh data lokal (tugas, jadwal, dan evaluasi) tetap tersimpan dan tidak dihapus.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button
              variant="secondary"
              onClick={() => setConfirmDisconnectOpen(false)}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                await disconnectSync();
                setSyncInfo({
                  status: 'needs_code',
                  lastSyncAt: null,
                  message: null,
                });
                setConfirmDisconnectOpen(false);
                addToast({
                  message: 'Sync di perangkat ini diputuskan. Data lokal tetap utuh.',
                  tone: 'neutral',
                });
              }}
            >
              Ya, putuskan sync
            </Button>
          </div>
        </div>
      </ModalSheet>

      {/* MODAL: CONFIRM JSON IMPORT */}
      <ModalSheet
        open={pendingImport !== null}
        onClose={() => setPendingImport(null)}
        title="Konfirmasi impor data JSON"
      >
        {pendingImport && (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              File backup valid ditemukan ({pendingImport.data.tasks.length} tugas,{' '}
              {pendingImport.data.schedulePlans.length} rencana,{' '}
              {pendingImport.data.airdrops?.length ?? 0} airdrop,{' '}
              {pendingImport.data.slotLogs.length} catatan evaluasi). Pilih cara impor:
            </p>
            <div className="space-y-2">
              <Button
                className="w-full"
                onClick={async () => {
                  await importPayloadToDb(db, pendingImport, 'merge');
                  setPendingImport(null);
                  addToast({
                    message: 'Backup digabungkan dengan data lokal.',
                    tone: 'success',
                  });
                }}
              >
                Gabungkan dengan data saat ini (Aman)
              </Button>
              <Button
                variant="destructive"
                className="w-full"
                onClick={async () => {
                  await importPayloadToDb(db, pendingImport, 'replace');
                  setPendingImport(null);
                  addToast({
                    message: 'Data lokal diganti dengan isi file backup.',
                    tone: 'success',
                  });
                }}
              >
                Timpa seluruh data lokal dengan backup ini
              </Button>
              <Button
                variant="tertiary"
                className="w-full"
                onClick={() => setPendingImport(null)}
              >
                Batal
              </Button>
            </div>
          </div>
        )}
      </ModalSheet>

      {/* MODAL: UBAH KODE AKSES LOGIN LOKAL */}
      <ModalSheet
        open={changeLockOpen}
        onClose={() => setChangeLockOpen(false)}
        title="Ubah kode akses login"
        description="Masukkan kode akses saat ini dan kode akses baru untuk perangkat ini."
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="cur-lock-code"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Kode akses saat ini
            </label>
            <input
              id="cur-lock-code"
              type="password"
              value={curLockCode}
              onChange={(e) => {
                setLockChangeError(null);
                setCurLockCode(e.target.value);
              }}
              className="w-full min-h-[44px] px-3.5 rounded-control bg-muted border border-border text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="new-lock-code"
              className="block text-xs font-medium text-text-secondary mb-1.5"
            >
              Kode akses baru
            </label>
            <input
              id="new-lock-code"
              type="password"
              value={newLockCode}
              onChange={(e) => {
                setLockChangeError(null);
                setNewLockCode(e.target.value);
              }}
              placeholder="Minimal 8 karakter atau 2–3 kata"
              className="w-full min-h-[44px] px-3.5 rounded-control bg-muted border border-border text-sm"
            />
          </div>
          {lockChangeError && (
            <p role="alert" className="text-xs text-danger">
              {lockChangeError}
            </p>
          )}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button variant="secondary" onClick={() => setChangeLockOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={async () => {
                const res = await changeLocalLockCode(curLockCode, newLockCode);
                if (!res.ok) {
                  setLockChangeError(res.error ?? 'Gagal mengubah kode akses.');
                  return;
                }
                setChangeLockOpen(false);
                addToast({
                  message: 'Kode akses login berhasil diperbarui.',
                  tone: 'success',
                });
              }}
            >
              Simpan kode baru
            </Button>
          </div>
        </div>
      </ModalSheet>
    </div>
  );
}
