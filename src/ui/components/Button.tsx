import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';

type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'destructive';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-primary-btn text-primary-fg border border-transparent hover:bg-primary-btn-hover active:opacity-90 font-medium',
  secondary:
    'bg-surface text-text-primary border border-border hover:bg-raised active:bg-muted font-medium',
  tertiary:
    'bg-transparent text-text-secondary border border-transparent hover:text-text-primary hover:bg-muted active:bg-raised font-medium',
  destructive:
    'bg-danger-soft text-danger border border-danger/30 hover:bg-danger/20 active:opacity-90 font-medium',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[38px] px-3 py-1.5 text-sm rounded-control',
  md: 'min-h-[44px] px-4 py-2 text-sm rounded-control',
  lg: 'min-h-[48px] px-5 py-2.5 text-base rounded-control',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none select-none',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
