// The routed slide-over detail panel primitive (design plan §3): docks over ~55-60% of the viewport
// with the queue still visible/filtered on the left, rather than a full-page navigation or an
// unrouted modal — bookmarkable, back-button-safe, and instant to close since the queue underneath
// stays mounted.
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn.js';

export const Sheet = DialogPrimitive.Root;

export function SheetContent({ className, children, onClose }: { className?: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-neutral-900/30 data-[state=open]:animate-in data-[state=open]:fade-in" />
      <DialogPrimitive.Content
        className={cn(
          'fixed inset-y-0 right-0 z-50 flex w-full max-w-3xl flex-col border-l border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-950',
          className,
        )}
        onEscapeKeyDown={onClose}
        onPointerDownOutside={onClose}
      >
        <DialogPrimitive.Close
          className="absolute right-4 top-4 rounded-sm p-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </DialogPrimitive.Close>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
