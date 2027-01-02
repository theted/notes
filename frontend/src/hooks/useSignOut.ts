import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/toast';
import { hasUnsaved, saveEverywhere } from '../lib/session';
import { useStable } from './useStable';

// Signing out, by choice or because the server no longer takes the password (`rejected`). Either
// way it asks first if some text can't be saved.
export const useSignOut = (rejected: boolean, onLeave: () => void) => {
  const { isAuthed, logout } = useAuth();
  const show = useToast();
  const [askingLeave, setAskingLeave] = useState(false);

  const signOut = () => {
    onLeave();
    setAskingLeave(false);
    logout();
  };
  const askSignOut = async () => {
    // Without an answer from the server, what's on this device decides
    const slow = new Promise<boolean>((resolve) => setTimeout(() => resolve(hasUnsaved()), 5_000));
    if (await Promise.race([saveEverywhere(), slow])) setAskingLeave(true);
    else signOut();
  };
  const onSignedOut = useStable(() => {
    if (hasUnsaved()) {
      setAskingLeave(true);
      return;
    }
    show({ title: 'You were signed out.', description: 'Enter your password again.' });
    signOut();
  });
  useEffect(() => {
    if (isAuthed && rejected) onSignedOut();
  }, [isAuthed, rejected, onSignedOut]);

  const stay = () => setAskingLeave(false);
  return { askingLeave, stay, signOut, askSignOut, onSignedOut };
};
