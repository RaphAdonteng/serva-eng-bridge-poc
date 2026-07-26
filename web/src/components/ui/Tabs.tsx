import { cn } from '../../lib/cn.js';

export interface TabItem {
  key: string;
  label: string;
  count?: number;
  disabled?: boolean;
  disabledReason?: string;
}

export function Tabs({ items, active, onSelect }: { items: TabItem[]; active: string | null; onSelect: (key: string | null) => void }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-neutral-200 dark:border-neutral-800">
      {items.map((item) => {
        const selected = active === item.key;
        return (
          <button
            key={item.key}
            disabled={item.disabled}
            title={item.disabled ? item.disabledReason : undefined}
            onClick={() => !item.disabled && onSelect(selected ? null : item.key)}
            className={cn(
              'relative -mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
              item.disabled && 'cursor-not-allowed opacity-40',
              !item.disabled &&
                (selected
                  ? 'border-primary-600 text-primary-700 dark:text-primary-100'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100'),
              item.disabled && 'border-transparent text-neutral-400',
            )}
          >
            {item.label}
            {item.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[11px] tabular-nums',
                  selected ? 'bg-primary-100 text-primary-700 dark:bg-primary-600/20 dark:text-primary-100' : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800',
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
