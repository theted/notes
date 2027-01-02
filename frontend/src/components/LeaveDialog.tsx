import React from 'react';
import Button from './Button';
import Dialog from './Dialog';

type Props = { open: boolean; onStay: () => void; onLeave: () => void };

// Signing out would throw away text the server doesn't have
const LeaveDialog = ({ open, onStay, onLeave }: Props) => (
  <Dialog open={open} onClose={onStay} title="Some of your text isn't saved yet">
    <p className="mt-2 text-soft">
      It hasn't reached the server and is only on this device, here or in another tab. Signing out
      removes it.
    </p>
    <div className="mt-6 flex flex-wrap justify-end gap-2">
      <Button onClick={onStay}>Stay signed in</Button>
      <Button look="danger" onClick={onLeave}>
        Sign out and lose it
      </Button>
    </div>
  </Dialog>
);

export default LeaveDialog;
