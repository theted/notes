import React from 'react';
import { SHORTCUTS } from '../config/shortcuts';
import Button from './Button';
import Dialog from './Dialog';

const ShortcutsDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => (
  <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" wide>
    <div className="mt-4 gap-x-10 open:columns-2">
      {SHORTCUTS.map((group) => (
        <section key={group.title} className="break-inside-avoid pb-5">
          <h3 className="font-semibold">{group.title}</h3>
          <dl className="mt-1.5">
            {group.shortcuts.map(({ keys, does }) => (
              <div key={does} className="flex justify-between gap-4 border-t border-line py-1.5">
                <dt className="text-soft">{does}</dt>
                <dd className="shrink-0 space-x-1.5 text-right">
                  {keys.map((key) => (
                    <kbd key={key} className="rounded bg-sunk px-1.5 py-0.5 font-sans text-sm">
                      {key}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
    <div className="flex justify-end">
      <Button autoFocus onClick={onClose}>
        Close
      </Button>
    </div>
  </Dialog>
);

export default ShortcutsDialog;
