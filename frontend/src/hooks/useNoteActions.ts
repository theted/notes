import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  ConflictError,
  isUnauthorized,
  reasonFor,
  remixNote,
  RemixLimitError,
  restoreOriginal,
  type Note,
} from '../api';
import { useToast } from '../components/toast';
import type { Voice } from '../config/voices';
import { removeNote } from '../lib/session';

type Options = {
  // Saves what's being written, so that a remix starts from it
  flush: () => Promise<void> | undefined;
  onRemixed: () => void;
  onDeleted: (id: number) => void;
  onSignedOut: () => void;
};

// The last remix in this visit. `turn` counts the texts it has put on the page.
export type Remixed = { voice: Voice; restored: boolean; turn: number };

// Remixes left today at which a remix starts mentioning the count
const REMIX_LOW = 5;

// Remixing, going back to the text from before, and deleting
export const useNoteActions = (id: number | 'new', options: Options) => {
  const { flush, onRemixed, onDeleted, onSignedOut } = options;
  const queryClient = useQueryClient();
  const show = useToast();
  const [remixed, setRemixed] = useState<Remixed | null>(null);

  const store = (note: Note) => {
    queryClient.setQueryData(['note', note.id], note);
    void queryClient.invalidateQueries({ queryKey: ['notes'] });
  };
  const failed = (title: string, e: unknown) => {
    if (isUnauthorized(e)) onSignedOut();
    else show({ title, description: reasonFor(e) });
  };

  const remix = useMutation({
    mutationFn: async (voice: Voice) => {
      await flush();
      return remixNote(id as number, voice.id);
    },
    onSuccess: ({ note, remaining }, voice) => {
      store(note);
      setRemixed((last) => ({ voice, restored: false, turn: (last?.turn ?? 0) + 1 }));
      onRemixed();
      if (remaining === null || remaining > REMIX_LOW) return;
      show({
        title:
          remaining === 0
            ? 'That was the last remix for today.'
            : `${remaining} ${remaining === 1 ? 'remix' : 'remixes'} left today.`,
        description: 'The limit resets at midnight UTC.',
      });
    },
    onError: (e) => {
      if (e instanceof RemixLimitError) {
        show({ title: 'No remixes left today.', description: e.message });
      } else if (e instanceof ConflictError) {
        store(e.current);
        show({
          title: "The remix wasn't saved,",
          description: 'because the note changed meanwhile.',
        });
      } else if (e instanceof ApiError && e.status >= 500) {
        show({
          title: "Couldn't remix this note.",
          description: "The AI didn't answer. Try again in a moment.",
        });
      } else failed("Couldn't remix this note.", e);
    },
  });

  const swap = useMutation({
    mutationFn: async () => {
      await flush();
      return restoreOriginal(id as number);
    },
    onSuccess: (note) => {
      store(note);
      setRemixed((last) => last && { ...last, restored: !last.restored, turn: last.turn + 1 });
    },
    onError: (e) => failed("Couldn't bring the other version back.", e),
  });

  const remove = useMutation({
    mutationFn: () => removeNote(id as number),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['note', id] });
      void queryClient.invalidateQueries({ queryKey: ['notes'] });
      onDeleted(id as number);
    },
    onError: (e) => failed("Couldn't delete this note.", e),
  });

  return {
    remix: remix.mutate,
    // The voice a remix is under way in
    busyWith: remix.isPending ? remix.variables : null,
    remixed,
    swap: () => swap.mutate(),
    isSwapping: swap.isPending,
    remove: remove.mutate,
    isRemoving: remove.isPending,
  };
};
