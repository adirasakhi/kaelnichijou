import { X } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { cn } from '@/utils/cn';

const TONE_CLASSES = {
  neutral: 'border-border bg-raised text-text-primary',
  success: 'border-success/40 bg-raised text-text-primary',
  warning: 'border-warning/40 bg-raised text-text-primary',
  danger: 'border-danger/40 bg-raised text-text-primary',
};

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const swNeedRefresh = useAppStore((s) => s.swNeedRefresh);
  const applySwUpdate = useAppStore((s) => s.applySwUpdate);
  const setSwNeedRefresh = useAppStore((s) => s.setSwNeedRefresh);

  if (toasts.length === 0 && !swNeedRefresh) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-20 sm:bottom-5 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 sm:w-96 pointer-events-none safe-bottom"
    >
      {swNeedRefresh && (
        <div
          role="status"
          className="pointer-events-auto flex items-center justify-between gap-3 rounded-card border border-primary/50 bg-raised px-4 py-3 shadow-xl"
        >
          <div className="text-sm text-text-primary">
            <p className="font-medium">Versi baru tersedia</p>
            <p className="text-xs text-text-secondary">
              Muat ulang saat kamu siap untuk memakai pembaruan.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void applySwUpdate?.();
              }}
              className="min-h-[36px] px-3 rounded-control bg-primary-btn text-primary-fg text-xs font-medium hover:bg-primary-btn-hover"
            >
              Muat ulang
            </button>
            <button
              type="button"
              onClick={() => setSwNeedRefresh(false)}
              aria-label="Tutup pemberitahuan pembaruan"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={cn(
            'pointer-events-auto flex items-center justify-between gap-3 rounded-card border px-4 py-3 shadow-xl',
            TONE_CLASSES[toast.tone]
          )}
        >
          <span className="text-sm leading-snug">{toast.message}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  void toast.onAction?.();
                  dismissToast(toast.id);
                }}
                className="min-h-[36px] px-2.5 rounded-control text-xs font-semibold text-primary-hover hover:bg-primary-soft"
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Tutup notifikasi"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-control text-text-secondary hover:text-text-primary"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
