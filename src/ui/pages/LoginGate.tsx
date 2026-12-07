import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { evaluateAccessCodeStrength } from '@/domain/syncEngine';
import {
  getAuthStatus,
  setupLocalLockCode,
  verifyAndUnlock,
} from '@/services/authService';
import { useAppStore } from '@/store/useAppStore';
import { Button } from '@/ui/components/Button';
import { cn } from '@/utils/cn';

const MAX_ATTEMPTS = 5;
const COOLDOWN_MS = 30_000;

export function LoginGate({ children }: { children: ReactNode }) {
  const authChecked = useAppStore((s) => s.authChecked);
  const isUnlocked = useAppStore((s) => s.isUnlocked);
  const authMode = useAppStore((s) => s.authMode);
  const setAuthState = useAppStore((s) => s.setAuthState);

  const [code, setCode] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [alsoSync, setAlsoSync] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let mounted = true;
    const initAuth = async () => {
      const status = await getAuthStatus();
      if (!mounted) return;
      setAuthState({
        authChecked: true,
        isUnlocked: status.isUnlocked,
        authMode: status.mode,
      });
    };
    void initAuth();
    return () => {
      mounted = false;
    };
  }, [setAuthState]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const id = window.setInterval(() => {
      const cur = Date.now();
      setNowMs(cur);
      if (cur >= cooldownUntil) {
        setCooldownUntil(0);
        setFailedCount(0);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  if (!authChecked) {
    return (
      <div className="min-h-[100dvh] bg-app flex items-center justify-center p-4">
        <div className="flex items-center gap-2.5 text-sm text-text-secondary">
          <img src="/favicon.svg" alt="" className="w-7 h-7 rounded-md" />
          <span>Memuat ruang kerja…</span>
        </div>
      </div>
    );
  }

  if (isUnlocked) {
    return <>{children}</>;
  }

  const remainingCooldownSec = Math.max(
    0,
    Math.ceil((cooldownUntil - nowMs) / 1000)
  );
  const isCoolingDown = remainingCooldownSec > 0;
  const strength = evaluateAccessCodeStrength(code);

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isCoolingDown) return;
    if (!code.trim()) {
      setError('Masukkan kode aksesmu untuk melanjutkan.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await verifyAndUnlock(code);
      if (res.ok) {
        setCode('');
        setFailedCount(0);
        setAuthState({ authChecked: true, isUnlocked: true });
      } else {
        const nextFails = failedCount + 1;
        setFailedCount(nextFails);
        if (nextFails >= MAX_ATTEMPTS) {
          const until = Date.now() + COOLDOWN_MS;
          setCooldownUntil(until);
          setNowMs(Date.now());
          setError(
            'Terlalu banyak percobaan salah. Tunggu 30 detik sebelum mencoba lagi.'
          );
        } else {
          setError('Kode akses tidak cocok. Periksa kembali lalu coba lagi.');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError('Buat kode akses terlebih dahulu.');
      return;
    }
    if (code !== confirmCode) {
      setError('Konfirmasi kode akses belum cocok.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await setupLocalLockCode(code, alsoSync);
      setCode('');
      setConfirmCode('');
      setAuthState({
        authChecked: true,
        isUnlocked: true,
        authMode: 'local',
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal menyimpan kode akses.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-app text-text-primary flex items-center justify-center p-4 safe-top safe-bottom">
      <div className="w-full max-w-md rounded-section border border-border bg-surface p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <img
            src="/favicon.svg"
            alt="Logo KaelNichijou"
            className="w-10 h-10 rounded-xl shrink-0"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-text-primary">
              KaelNichijou
            </h1>
            <p className="text-xs text-text-secondary">
              Rancang harimu. Jalani prosesnya. Pahami progresmu.
            </p>
          </div>
        </div>

        {authMode === 'setup' ? (
          <form onSubmit={handleSetupSubmit} className="space-y-4">
            <div className="rounded-card border border-border bg-muted p-3.5 space-y-1">
              <p className="text-sm font-medium text-text-primary flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-neon-cyan shrink-0" />
                <span>Siapkan kode akses ruang kerjamu</span>
              </p>
              <p className="text-xs text-text-secondary leading-relaxed">
                Kode ini menjaga agar daftar tugas, jadwal, dan catatan airdrop hanya bisa dibuka olehmu di perangkat ini.
              </p>
            </div>

            <div>
              <label
                htmlFor="setup-access-code"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Buat kode akses
              </label>
              <div className="relative">
                <input
                  id="setup-access-code"
                  type={showCode ? 'text' : 'password'}
                  value={code}
                  onChange={(e) => {
                    setError(null);
                    setCode(e.target.value);
                  }}
                  placeholder="Minimal 8 karakter atau 2–3 kata"
                  autoComplete="new-password"
                  autoFocus
                  className="w-full min-h-[44px] pl-3.5 pr-12 rounded-control bg-muted border border-border text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowCode((v) => !v)}
                  aria-label={
                    showCode ? 'Sembunyikan kode akses' : 'Tampilkan kode akses'
                  }
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary"
                >
                  {showCode ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {code.trim().length > 0 && (
                <div className="mt-1.5 space-y-1">
                  <p className="text-xs text-text-secondary">
                    Kekuatan kode:{' '}
                    <strong
                      className={cn(
                        strength.level === 'strong'
                          ? 'text-success'
                          : strength.level === 'moderate'
                          ? 'text-info'
                          : 'text-warning'
                      )}
                    >
                      {strength.label}
                    </strong>
                  </p>
                  {strength.warning && (
                    <p className="text-xs text-warning">{strength.warning}</p>
                  )}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="setup-confirm-code"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Ulangi kode akses
              </label>
              <input
                id="setup-confirm-code"
                type={showCode ? 'text' : 'password'}
                value={confirmCode}
                onChange={(e) => {
                  setError(null);
                  setConfirmCode(e.target.value);
                }}
                placeholder="Ketik ulang kode akses"
                autoComplete="new-password"
                className="w-full min-h-[44px] px-3.5 rounded-control bg-muted border border-border text-sm"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={alsoSync}
                onChange={(e) => setAlsoSync(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-primary shrink-0"
              />
              <span>
                Sekaligus pakai kode ini sebagai kode brankas Cloud Sync (bisa diubah nanti di Pengaturan).
              </span>
            </label>

            {error && (
              <p role="alert" className="text-xs text-danger">
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              <span>{submitting ? 'Menyimpan…' : 'Simpan kode & masuk'}</span>
            </Button>
          </form>
        ) : (
          <form onSubmit={handleUnlockSubmit} className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-text-primary flex items-center gap-2">
                <Lock className="w-4 h-4 text-primary-hover" aria-hidden="true" />
                <span>Masuk ke ruang kerja</span>
              </h2>
              <p className="text-xs text-text-secondary">
                {authMode === 'env'
                  ? 'Masukkan kode akses yang sudah dikonfigurasi untuk membuka KaelNichijou.'
                  : 'Masukkan kode aksesmu untuk membuka catatan, jadwal, dan airdrop.'}
              </p>
            </div>

            <div>
              <label
                htmlFor="login-access-code"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Kode akses
              </label>
              <div className="relative">
                <input
                  id="login-access-code"
                  type={showCode ? 'text' : 'password'}
                  value={code}
                  onChange={(e) => {
                    setError(null);
                    setCode(e.target.value);
                  }}
                  disabled={isCoolingDown}
                  placeholder="Masukkan kode akses…"
                  autoComplete="current-password"
                  autoFocus
                  className="w-full min-h-[44px] pl-3.5 pr-12 rounded-control bg-muted border border-border text-sm disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowCode((v) => !v)}
                  aria-label={
                    showCode ? 'Sembunyikan kode akses' : 'Tampilkan kode akses'
                  }
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary"
                >
                  {showCode ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs text-danger">
                {error}
                {isCoolingDown ? ` (${remainingCooldownSec} dtk)` : ''}
              </p>
            )}

            <Button
              type="submit"
              className="w-full"
              disabled={submitting || isCoolingDown}
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              <span>
                {isCoolingDown
                  ? `Tunggu ${remainingCooldownSec} detik`
                  : submitting
                  ? 'Memeriksa…'
                  : 'Masuk'}
              </span>
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
