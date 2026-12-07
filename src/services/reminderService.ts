import { db } from '@/db/database';
import { getActiveSettings } from '@/db/repositories';
import { parseTimeToMinutes, toLocalDateString } from '@/domain/dateUtils';
import { resolveDaySchedule } from '@/domain/scheduleEngine';

const FIRED_STORAGE_KEY = 'kael-fired-reminders-v1';

function getFiredKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(arr.slice(-100));
  } catch {
    return new Set();
  }
}

function markFiredKey(key: string): void {
  try {
    const set = getFiredKeys();
    set.add(key);
    localStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-100)));
  } catch {
    // Ignore storage quota issues
  }
}

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function showAppNotification(
  title: string,
  body: string,
  navigateUrl?: string
): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          data: { url: navigateUrl ?? '/evaluasi' },
        });
        return true;
      }
    }
    const notif = new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
    });
    if (navigateUrl) {
      notif.onclick = () => {
        window.focus();
        window.location.href = navigateUrl;
      };
    }
    return true;
  } catch {
    return false;
  }
}

export async function checkAndTriggerReminders(): Promise<void> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;

  const settings = await getActiveSettings();
  if (!settings.reminder_enabled && !settings.slot_reminder_enabled) return;

  const now = new Date();
  const todayStr = toLocalDateString(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const fired = getFiredKeys();

  // 1. Nightly evaluation reminder (neutral text, never includes private notes)
  if (settings.reminder_enabled) {
    const targetMinutes = parseTimeToMinutes(settings.reminder_time);
    const evalKey = `eval:${todayStr}:${settings.reminder_time}`;
    if (nowMinutes >= targetMinutes && nowMinutes <= targetMinutes + 60 && !fired.has(evalKey)) {
      const todayLogs = await db.slotLogs
        .where('date')
        .equals(todayStr)
        .filter((l) => l.deleted_at === null)
        .count();

      if (todayLogs === 0) {
        await showAppNotification(
          'KaelNichijou',
          'Saatnya mengisi evaluasi hari ini',
          '/evaluasi'
        );
      }
      markFiredKey(evalKey);
    }
  }

  // 2. Optional pre-slot reminder
  if (settings.slot_reminder_enabled) {
    const [plans, versions, templateSlots, overrides, logs, categories, airdrops] = await Promise.all([
      db.schedulePlans.toArray(),
      db.templateVersions.toArray(),
      db.templateSlots.toArray(),
      db.dayOverrides.toArray(),
      db.slotLogs.where('date').equals(todayStr).toArray(),
      db.categories.toArray(),
      db.airdrops.toArray(),
    ]);

    const resolved = resolveDaySchedule({
      date: todayStr,
      plans,
      versions,
      templateSlots,
      overrides,
      logs,
      categories,
      airdrops,
    });

    if (!resolved.isHoliday) {
      const offset = settings.slot_reminder_minutes_before || 5;
      for (const slot of resolved.slots) {
        const startMin = parseTimeToMinutes(slot.start_time);
        const triggerMin = startMin - offset;
        const slotKey = `slot:${todayStr}:${slot.slot_id}:${slot.start_time}`;
        if (nowMinutes >= triggerMin && nowMinutes < startMin && !fired.has(slotKey)) {
          await showAppNotification(
            'Jadwal berikutnya',
            `${slot.start_time} — kegiatan terjadwal akan segera dimulai`,
            '/hari-ini'
          );
          markFiredKey(slotKey);
        }
      }
    }
  }
}
