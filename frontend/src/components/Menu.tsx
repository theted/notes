import React, { useEffect, useRef, useState } from 'react';
import Button from './Button';
import { MoreIcon } from './icons';

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; hint?: string };

type Props = { label: string; items: MenuItem[]; footer?: React.ReactNode };

// The "more" button: arrow keys move through the items, Escape goes back to the button
const Menu = ({ label, items, footer }: Props) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    // Keys belong to the menu while it's open, not to the page's shortcuts
    e.stopPropagation();
    const all = Array.from(box.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? []);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (to: number) => {
      e.preventDefault();
      all[(to + all.length) % all.length]?.focus();
    };
    if (e.key === 'Escape') {
      setOpen(false);
      trigger.current?.focus();
    } else if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
    else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div ref={box} className="relative" onKeyDown={onKeyDown}>
      <Button
        ref={trigger}
        square
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreIcon />
      </Button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className="absolute top-full right-0 z-30 mt-1 w-64 animate-appear rounded-lg border border-line bg-page p-1.5 shadow-xl"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-[0.9375rem] hover:bg-sunk focus-visible:bg-sunk ${item.danger ? 'text-danger' : ''}`}
            >
              {item.label}
              {item.hint && <span className="text-sm text-soft">{item.hint}</span>}
            </button>
          ))}
          {footer && (
            <div className="mt-1 border-t border-line px-3 pt-2 pb-1 text-sm text-soft">
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Menu;
