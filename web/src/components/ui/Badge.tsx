import * as React from 'react';
import { cn } from '../../lib/cn.js';
import { toneClasses, type StatusTone } from '../../design-system/statusTokens.js';
import type { LucideIcon } from 'lucide-react';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone: StatusTone;
  icon?: LucideIcon;
}

export function Badge({ tone, icon: Icon, className, children, ...props }: BadgeProps) {
  const { bg, text } = toneClasses(tone);
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium', bg, text, className)}
      {...props}
    >
      {Icon && <Icon className="h-3.5 w-3.5" strokeWidth={2.5} />}
      {children}
    </span>
  );
}
