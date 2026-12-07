import type { BaseEntity } from '@/types/models';

export interface AccessCodeStrength {
  level: 'short' | 'moderate' | 'strong';
  label: string;
  warning: string | null;
}

const HASH_PEPPER = 'kaelnichijou-v1-vault';

/**
 * Deterministic SHA-256 hex digest of an access code.
 * Never store or display the raw access code or expose this hash in the UI.
 */
export async function hashAccessCode(code: string): Promise<string> {
  const normalized = code.trim();
  const data = new TextEncoder().encode(`${HASH_PEPPER}:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function evaluateAccessCodeStrength(code: string): AccessCodeStrength {
  const trimmed = code.trim();
  if (trimmed.length < 8) {
    return {
      level: 'short',
      label: 'Pendek',
      warning:
        'Kode pendek lebih mudah ditebak. Disarankan minimal 8 karakter atau 2–3 kata.',
    };
  }
  const hasMultipleWords = /\s|-|_/.test(trimmed) || trimmed.length >= 14;
  const hasVariety =
    (/[a-z]/.test(trimmed) && /[A-Z]/.test(trimmed)) || /\d/.test(trimmed);

  if (hasMultipleWords || (trimmed.length >= 10 && hasVariety)) {
    return {
      level: 'strong',
      label: 'Kuat',
      warning: null,
    };
  }

  return {
    level: 'moderate',
    label: 'Cukup',
    warning: null,
  };
}

/**
 * Last-Write-Wins merge for any BaseEntity collection.
 * Preserves soft-deletes (`deleted_at` set) so deletions propagate across devices.
 */
export function mergeEntityLists<T extends BaseEntity>(
  localItems: T[],
  remoteItems: T[]
): T[] {
  const map = new Map<string, T>();

  for (const item of localItems) {
    map.set(item.id, item);
  }

  for (const remote of remoteItems) {
    const local = map.get(remote.id);
    if (!local) {
      map.set(remote.id, remote);
      continue;
    }

    if (remote.updated_at > local.updated_at) {
      map.set(remote.id, remote);
    } else if (remote.updated_at === local.updated_at) {
      // Deterministic tie-breaker: prefer deleted_at or higher device_id
      if (remote.deleted_at && !local.deleted_at) {
        map.set(remote.id, remote);
      } else if (remote.device_id > local.device_id) {
        map.set(remote.id, remote);
      }
    }
  }

  return Array.from(map.values());
}
