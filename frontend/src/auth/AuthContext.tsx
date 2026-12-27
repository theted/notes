import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { hasPassword, isPasswordCurrent, setPassword, signIn } from '../api';
import { flushAll, forgetSessions } from '../lib/session';
import { queryClient } from '../queryClient';

type AuthContextValue = {
  isAuthed: boolean;
  // The password opened a notebook nobody had opened before
  isNewNotebook: boolean;
  // Throws what the API threw if the notebook couldn't be opened
  login: (password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Everything the app keeps on this device, apart from the theme: that belongs to the device, not
// to the notebook
const clearNotebook = () => {
  forgetSessions();
  setPassword(null);
  queryClient.clear();
  try {
    const theme = localStorage.getItem('notes-theme');
    localStorage.clear();
    sessionStorage.clear();
    if (theme) localStorage.setItem('notes-theme', theme);
  } catch {
    // No storage, so nothing was kept
  }
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [isAuthed, setIsAuthed] = useState(hasPassword);
  const [isNewNotebook, setIsNewNotebook] = useState(false);

  const login = useCallback(async (password: string) => {
    const { userId, isNew } = await signIn(password);
    try {
      localStorage.setItem('password', password);
      localStorage.setItem('userId', String(userId));
    } catch {
      throw new Error('This browser blocks storage, which the app needs to stay signed in.');
    }
    setPassword(password);
    setIsNewNotebook(isNew);
    setIsAuthed(true);
  }, []);

  const logout = useCallback(() => {
    clearNotebook();
    setIsNewNotebook(false);
    setIsAuthed(false);
  }, []);

  // Another tab signed out or opened a different notebook: save what's open here, then follow
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if ((e.key !== null && e.key !== 'password') || isPasswordCurrent()) return;
      // Text that can't be saved was asked about over there
      void flushAll().finally(() => {
        forgetSessions();
        window.location.reload();
      });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo(
    () => ({ isAuthed, isNewNotebook, login, logout }),
    [isAuthed, isNewNotebook, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
