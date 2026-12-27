import React, { useEffect, useRef } from 'react';
import { cn } from '../lib/utils';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  children: React.ReactNode;
};

// A native modal dialog: focus stays inside, Escape closes it, and focus goes back afterwards
const Dialog = ({ open, onClose, title, wide = false, children }: Props) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        // Outside the box, the click lands on the dialog element itself
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        'm-auto max-h-[calc(100dvh-2rem)] rounded-xl bg-page p-0 text-ink shadow-2xl backdrop:bg-cloth-spine/60 [[open]]:animate-appear',
        wide ? 'w-[min(56rem,calc(100vw-2rem))]' : 'w-[min(30rem,calc(100vw-2rem))]',
      )}
    >
      <div className="p-6">
        <h2 id={titleId} className="text-xl font-bold tracking-tight">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
};

export default Dialog;
