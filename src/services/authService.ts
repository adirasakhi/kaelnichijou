import { db, ensureInitialData } from '@/db/database';
import { hashAccessCode } from '@/domain/syncEngine';
import { setupAccessCode } from '@/sync/syncClient';

const SESSION_STORAGE_KEY = 'kael-auth-session-hash';

export type AuthMode = 'env' | 'local' | 'setup';

export interface AuthStatusResult {
  mode: AuthMode;
  requiredHash: string | null;
  isUnlocked: boolean;
}

export async function getEnvAccessCodeHash(): Promise<string | null> {
  const envHash = (import.meta.env.VITE_ACCESS_CODE_HASH ?? '').trim().toLowerCase();
  if (/^[a-f0-9]{64}$/.test(envHash)) {
    return envHash;
  }
  const envPlain = (import.meta.env.VITE_ACCESS_CODE ?? '').trim();
  if (envPlain.length > 0) {
    return hashAccessCode(envPlain);
  }
  return null;
}

export async function getAuthStatus(): Promise<AuthStatusResult> {
  const envHash = await getEnvAccessCodeHash();
  const meta = await ensureInitialData();

  if (envHash) {
    let saved = '';
    try {
      saved = localStorage.getItem(SESSION_STORAGE_KEY) ?? '';
    } catch {
      saved = '';
    }
    return {
      mode: 'env',
      requiredHash: envHash,
      isUnlocked: saved === envHash,
    };
  }

  const localHash = meta.lock_code_hash ?? meta.access_code_hash ?? null;
  if (!localHash) {
    return {
      mode: 'setup',
      requiredHash: null,
      isUnlocked: false,
    };
  }

  let saved = '';
  try {
    saved = localStorage.getItem(SESSION_STORAGE_KEY) ?? '';
  } catch {
    saved = '';
  }

  return {
    mode: 'local',
    requiredHash: localHash,
    isUnlocked: saved === localHash,
  };
}

export async function verifyAndUnlock(rawCode: string): Promise<{ ok: boolean }> {
  const trimmed = rawCode.trim();
  if (!trimmed) return { ok: false };

  const status = await getAuthStatus();
  if (!status.requiredHash) return { ok: false };

  const candidateHash = await hashAccessCode(trimmed);
  if (candidateHash !== status.requiredHash) {
    return { ok: false };
  }

  try {
    localStorage.setItem(SESSION_STORAGE_KEY, status.requiredHash);
  } catch {
    // Ignore storage error
  }
  return { ok: true };
}

export async function setupLocalLockCode(
  rawCode: string,
  alsoEnableSync: boolean
): Promise<void> {
  const trimmed = rawCode.trim();
  if (!trimmed) {
    throw new Error('Kode akses tidak boleh kosong.');
  }
  const hash = await hashAccessCode(trimmed);
  await ensureInitialData();
  await db.localMeta.update('singleton', {
    lock_code_hash: hash,
  });

  if (alsoEnableSync) {
    await setupAccessCode(trimmed);
  }

  try {
    localStorage.setItem(SESSION_STORAGE_KEY, hash);
  } catch {
    // Ignore storage error
  }
}

export async function changeLocalLockCode(
  currentCode: string,
  newCode: string
): Promise<{ ok: boolean; error?: string }> {
  const status = await getAuthStatus();
  if (status.mode === 'env') {
    return {
      ok: false,
      error: 'Kode akses diatur lewat konfigurasi .env dan tidak dapat diubah dari halaman ini.',
    };
  }
  if (status.requiredHash) {
    const currentHash = await hashAccessCode(currentCode.trim());
    if (currentHash !== status.requiredHash) {
      return { ok: false, error: 'Kode akses saat ini tidak cocok.' };
    }
  }
  const nextTrimmed = newCode.trim();
  if (!nextTrimmed) {
    return { ok: false, error: 'Kode akses baru tidak boleh kosong.' };
  }
  const nextHash = await hashAccessCode(nextTrimmed);
  await db.localMeta.update('singleton', { lock_code_hash: nextHash });
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, nextHash);
  } catch {
    // Ignore
  }
  return { ok: true };
}

export function lockSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
