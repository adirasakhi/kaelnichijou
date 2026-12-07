import { CheckCircle2, CircleDashed, Clock, MinusCircle, CloudOff, AlertCircle, KeyRound, RefreshCw } from 'lucide-react';
import type { SlotEvalStatus, SyncStatus } from '@/types/models';
import { cn } from '@/utils/cn';

export function EvalStatusBadge({
  status,
  className,
}: {
  status: SlotEvalStatus | null;
  className?: string;
}) {
  if (status === 'done') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-success-soft text-success border border-success/30',
          className
        )}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Selesai</span>
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-warning-soft text-warning border border-warning/30',
          className
        )}
      >
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Sebagian</span>
      </span>
    );
  }
  if (status === 'skipped') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted text-text-secondary border border-border',
          className
        )}
      >
        <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Dilewati</span>
      </span>
    );
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-transparent text-text-secondary border border-border',
        className
      )}
    >
      <CircleDashed className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Belum dievaluasi</span>
    </span>
  );
}

export function SyncStatusBadge({
  status,
  isSyncing = false,
  compact = false,
}: {
  status: SyncStatus;
  isSyncing?: boolean;
  compact?: boolean;
}) {
  if (isSyncing) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-info-soft text-info border border-info/30">
        <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
        {!compact && <span>Menyinkronkan…</span>}
      </span>
    );
  }

  switch (status) {
    case 'synced':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-success-soft text-success border border-success/30">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Tersinkron</span>
        </span>
      );
    case 'pending':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-warning-soft text-warning border border-warning/30">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Menunggu sync</span>
        </span>
      );
    case 'offline':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-text-secondary border border-border">
          <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Offline</span>
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-danger-soft text-danger border border-danger/30">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Gagal menyinkronkan</span>
        </span>
      );
    case 'needs_code':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-text-secondary border border-border">
          <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Perlu kode akses</span>
        </span>
      );
  }
}
