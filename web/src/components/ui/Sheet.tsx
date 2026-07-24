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
          'fixed inset-y-3 right-3 z-50 flex w-full max-w-3xl flex-col rounded-3xl bg-white shadow-floating dark:bg-neutral-900',
          className,
        )}
        onEscapeKeyDown={onClose}
        onPointerDownOutside={onClose}
      >
        <DialogPrimitive.Close
          className="absolute right-5 top-5 rounded-xl p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </DialogPrimitive.Close>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
