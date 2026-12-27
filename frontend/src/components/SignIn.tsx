import React, { useEffect, useRef, useState } from 'react';
import { reasonFor } from '../api';
import { useAuth } from '../auth/AuthContext';
import type { Voice } from '../config/voices';
import Button from './Button';

type Props = { voice: Voice; onType: () => void };

// The closed notebook's cover: a headline, and a label with the password on it, where a school
// notebook has the name
const SignIn = ({ voice, onType }: Props) => {
  const { login } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Straight to the password on desktop; on touch screens a focused field pops the keyboard
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
  }, []);

  const onSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    // Chrome hides an autofilled password from React until the first gesture, so read the field
    const typed = password || input.current?.value || '';
    if (!typed) {
      setError('Enter a password to open your notebook.');
      input.current?.focus();
      return;
    }
    setOpening(true);
    setError(null);
    try {
      await login(typed);
    } catch (failure) {
      setError(reasonFor(failure));
      setOpening(false);
    }
  };

  return (
    <div className="flex min-h-full flex-col px-6 py-8 open:px-16 open:py-12">
      <p className="text-lg font-bold">Notes</p>
      <div className="my-auto max-w-[44rem] py-12">
        <h1
          key={voice.id}
          className="min-h-[2.1em] animate-settle text-[2.5rem] leading-[1.05] font-bold tracking-[-0.03em] open:text-[clamp(2.25rem,calc((56vw-8.7rem)/10.9),4.5rem)]"
        >
          {voice.lines.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </h1>
        <p className="mt-6 max-w-[30rem] text-lg leading-relaxed text-cloth-soft">
          Notes in Markdown that save while you type, with a search that forgives typos.
        </p>
        <form
          onSubmit={(e) => void onSubmit(e)}
          className="mt-10 max-w-[30rem] rounded-md bg-page p-5 text-ink shadow-[0_2px_0_var(--cloth-spine)]"
        >
          <label htmlFor="password" className="font-semibold">
            Password
          </label>
          <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-end">
            <input
              id="password"
              ref={input}
              type="password"
              autoComplete="current-password"
              value={password}
              aria-invalid={!!error}
              aria-describedby="password-help"
              onChange={(e) => {
                setPassword(e.target.value);
                onType();
              }}
              className="h-11 min-w-0 flex-1 rounded-none border-b-2 border-line bg-transparent text-lg outline-none focus:border-petrol"
            />
            <Button type="submit" look="solid" className="h-11" disabled={opening}>
              {opening ? 'Opening…' : 'Open notebook'}
            </Button>
          </div>
          <p id="password-help" className="mt-3 text-[0.9375rem] leading-snug">
            {error ? (
              <span role="alert" className="text-danger">
                {error}
              </span>
            ) : (
              <span className="text-soft">
                The password is the whole login: each one opens its own notebook, and a new one of 8
                characters or more starts an empty one.
              </span>
            )}
          </p>
        </form>
      </div>
    </div>
  );
};

export default SignIn;
