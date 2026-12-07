import {
  BookOpen,
  Briefcase,
  Code2,
  Coffee,
  Dumbbell,
  Heart,
  Home,
  Sparkles,
} from 'lucide-react';
import type { CategoryColorKey, CategoryIconKey } from '@/types/models';

export const CATEGORY_COLOR_META: Record<
  CategoryColorKey,
  { label: string; dotClass: string; badgeClass: string; borderClass: string }
> = {
  violet: {
    label: 'Ungu',
    dotClass: 'bg-primary',
    badgeClass: 'bg-primary-soft text-primary-hover border-primary/30',
    borderClass: 'border-l-primary',
  },
  cyan: {
    label: 'Sian',
    dotClass: 'bg-neon-cyan',
    badgeClass: 'bg-info-soft text-neon-cyan border-neon-cyan/30',
    borderClass: 'border-l-neon-cyan',
  },
  pink: {
    label: 'Merah Muda',
    dotClass: 'bg-neon-pink',
    badgeClass: 'bg-danger-soft text-neon-pink border-neon-pink/30',
    borderClass: 'border-l-neon-pink',
  },
  emerald: {
    label: 'Hijau',
    dotClass: 'bg-success',
    badgeClass: 'bg-success-soft text-success border-success/30',
    borderClass: 'border-l-success',
  },
  amber: {
    label: 'Kuning',
    dotClass: 'bg-warning',
    badgeClass: 'bg-warning-soft text-warning border-warning/30',
    borderClass: 'border-l-warning',
  },
  blue: {
    label: 'Biru',
    dotClass: 'bg-info',
    badgeClass: 'bg-info-soft text-info border-info/30',
    borderClass: 'border-l-info',
  },
  slate: {
    label: 'Netral',
    dotClass: 'bg-text-muted',
    badgeClass: 'bg-muted text-text-secondary border-border',
    borderClass: 'border-l-border',
  },
};

export const CATEGORY_ICON_OPTIONS: Array<{ key: CategoryIconKey; label: string }> = [
  { key: 'book', label: 'Buku / Belajar' },
  { key: 'briefcase', label: 'Kerja' },
  { key: 'home', label: 'Rumah / Pribadi' },
  { key: 'coffee', label: 'Istirahat' },
  { key: 'code', label: 'Koding' },
  { key: 'dumbbell', label: 'Olahraga' },
  { key: 'heart', label: 'Kesehatan' },
  { key: 'sparkles', label: 'Kreatif' },
];

export function CategoryIcon({
  icon,
  className = 'w-4 h-4',
}: {
  icon: CategoryIconKey | null | undefined;
  className?: string;
}) {
  switch (icon) {
    case 'briefcase':
      return <Briefcase className={className} aria-hidden="true" />;
    case 'home':
      return <Home className={className} aria-hidden="true" />;
    case 'coffee':
      return <Coffee className={className} aria-hidden="true" />;
    case 'code':
      return <Code2 className={className} aria-hidden="true" />;
    case 'dumbbell':
      return <Dumbbell className={className} aria-hidden="true" />;
    case 'heart':
      return <Heart className={className} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'book':
    default:
      return <BookOpen className={className} aria-hidden="true" />;
  }
}
