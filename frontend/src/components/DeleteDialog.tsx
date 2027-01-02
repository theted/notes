import React from 'react';
import Button from './Button';
import Dialog from './Dialog';

type Props = {
  open: boolean;
  title: string;
  busy: boolean;
  onClose: () => void;
  onDelete: () => void;
};

const DeleteDialog = ({ open, title, busy, onClose, onDelete }: Props) => (
  <Dialog open={open} onClose={onClose} title={`Delete “${title}”?`}>
    <p className="mt-2 text-soft">It will be gone for good.</p>
    <div className="mt-6 flex flex-wrap justify-end gap-2">
      <Button onClick={onClose}>Keep it</Button>
      <Button look="danger" disabled={busy} onClick={onDelete}>
        Delete note
      </Button>
    </div>
  </Dialog>
);

export default DeleteDialog;
