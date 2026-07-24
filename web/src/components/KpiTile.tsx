import type React from 'react';
import { cn } from '../lib/cn.js';

const TONE_CLASSES: Record<string, string> = {
  primary: 'bg-primary-100 text-primary-700 dark:bg-primary-600/20 dark:text-primary-100',
  success: 'bg-success-bg text-success dark:bg-success/20',
  warning: 'bg-warning-bg text-warning dark:bg-warning/20',
  info: 'bg-info-bg text-info dark:bg-info/20',
  danger: 'bg-danger-bg text-danger dark:bg-danger/20',
};

export function KpiTile({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'primary',
}: {
  label: string;
  value: React.ReactNode;
  sublabel?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: keyof typeof TONE_CLASSES;
}) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-card transition-shadow hover:shadow-soft dark:bg-neutral-900">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-neutral-500 dark:text-neutral-400">{label}</div>
          <div className="mt-2 font-display text-[1.75rem] font-bold leading-none tabular-nums text-neutral-900 dark:text-white">{value}</div>
          {sublabel && <div className="mt-1.5 text-xs text-neutral-400">{sublabel}</div>}
        </div>
        {Icon && (
          <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full', TONE_CLASSES[tone])}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
