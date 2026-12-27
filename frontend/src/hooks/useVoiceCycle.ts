import { useEffect, useState } from 'react';
import { VOICES, voiceFor, type Voice } from '../config/voices';
import { useMedia } from './useMedia';

const CYCLE_MS = 5200;

// The sign-in page's demo: moves on to the next voice by itself until someone picks one or starts
// typing. Stands still with reduced motion.
export const useVoiceCycle = (running: boolean) => {
  const [id, setId] = useState(VOICES[0].id);
  const [stopped, setStopped] = useState(false);
  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const cycling = running && !stopped && !calm;

  useEffect(() => {
    if (!cycling) return;
    const next = VOICES[(VOICES.findIndex((v) => v.id === id) + 1) % VOICES.length].id;
    const timer = window.setTimeout(() => setId(next), CYCLE_MS);
    return () => window.clearTimeout(timer);
  }, [cycling, id]);

  return {
    voice: voiceFor(id),
    pick: (voice: Voice) => {
      setStopped(true);
      setId(voice.id);
    },
    stop: () => setStopped(true),
  };
};
