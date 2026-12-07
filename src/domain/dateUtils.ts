import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
} from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import type { WeekdayKey } from '@/types/models';

export const WEEKDAY_LABELS_ID: Record<WeekdayKey, string> = {
  '1': 'Senin',
  '2': 'Selasa',
  '3': 'Rabu',
  '4': 'Kamis',
  '5': 'Jumat',
  '6': 'Sabtu',
  '0': 'Minggu',
};

export const WEEKDAY_ORDER_MON_FIRST: WeekdayKey[] = ['1', '2', '3', '4', '5', '6', '0'];

export function toLocalDateString(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd');
}

export function addLocalDays(dateStr: string, days: number): string {
  return format(addDays(parseISO(dateStr), days), 'yyyy-MM-dd');
}

export function subLocalDays(dateStr: string, days: number): string {
  return format(subDays(parseISO(dateStr), days), 'yyyy-MM-dd');
}

export function diffDaysInclusive(startDate: string, endDate: string): number {
  const diff = differenceInCalendarDays(parseISO(endDate), parseISO(startDate));
  return diff + 1;
}

export function getWeekdayKey(dateStr: string): WeekdayKey {
  return String(parseISO(dateStr).getDay()) as WeekdayKey;
}

export function formatIndonesianFullDate(dateStr: string): string {
  return format(parseISO(dateStr), 'EEEE, d MMMM yyyy', { locale: idLocale });
}

export function formatIndonesianShortDate(dateStr: string): string {
  return format(parseISO(dateStr), 'd MMM yyyy', { locale: idLocale });
}

export function formatIndonesianDayMonth(dateStr: string): string {
  return format(parseISO(dateStr), 'd MMM', { locale: idLocale });
}

export function formatLocalDateTime(isoUtc: string): string {
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return isoUtc;
  return format(d, 'd MMM yyyy, HH:mm', { locale: idLocale });
}

export function getTimeGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

/** Parses "HH:mm" into total minutes from midnight [0..1439]. */
export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.max(0, Math.min(1439, h * 60 + m));
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatSlotEndTime(startTime: string, durationMinutes: number): string {
  const start = parseTimeToMinutes(startTime);
  const end = Math.min(24 * 60, start + durationMinutes);
  if (end === 24 * 60) return '24:00';
  return minutesToTimeString(end);
}

export function formatDurationIndonesian(minutes: number): string {
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h} jam ${m} mnt`;
}

export function enumerateDateRange(startDate: string, endDate: string): string[] {
  if (startDate > endDate) return [];
  const days = diffDaysInclusive(startDate, endDate);
  const result: string[] = [];
  for (let i = 0; i < days; i++) {
    result.push(addLocalDays(startDate, i));
  }
  return result;
}

export function getWeekDatesMonToSun(anchorDateStr: string): string[] {
  const start = startOfWeek(parseISO(anchorDateStr), { weekStartsOn: 1 });
  const end = endOfWeek(parseISO(anchorDateStr), { weekStartsOn: 1 });
  return enumerateDateRange(format(start, 'yyyy-MM-dd'), format(end, 'yyyy-MM-dd'));
}

export function getMonthDateRange(anchorDateStr: string): { start: string; end: string } {
  const d = parseISO(anchorDateStr);
  return {
    start: format(startOfMonth(d), 'yyyy-MM-dd'),
    end: format(endOfMonth(d), 'yyyy-MM-dd'),
  };
}

/** Detects Hiragana, Katakana, or CJK Unified Ideographs so UI can set lang="ja". */
export function containsJapanese(text: string): boolean {
  return /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(text);
}
