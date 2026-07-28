// Small centered confirmation modal — distinct from Sheet (the routed slide-over detail panel):
// this is for a quick "are you sure?" before a destructive, hard-to-reverse action, not for
// navigable content. Built on the same @radix-ui/react-dialog primitive as Sheet.
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Button } from './Button.js';

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  pending?: boolean;
  onConfirm: () => void;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-neutral-900/30 data-[state=open]:animate-in data-[state=open]:fade-in" />
        <DialogPrimitive.Content
          className="fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-5 shadow-floating dark:bg-neutral-900"
          onEscapeKeyDown={() => onOpenChange(false)}
        >
          <DialogPrimitive.Title className="font-display text-base font-semibold text-neutral-900 dark:text-white">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">{description}</DialogPrimitive.Description>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              {cancelLabel}
            </Button>
            <Button variant="danger" size="sm" disabled={pending} onClick={onConfirm}>
              {pending ? 'Deleting…' : confirmLabel}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
