import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './auth/AuthContext';
import Book from './components/Book';
import { ToastProvider } from './components/toast';
import useVisitCounter from './hooks/useVisitCounter';
import { watchDrafts } from './lib/drafts';
import { flushAll, hasUnsavedHere } from './lib/session';
import { joinTabs } from './lib/tabs';
import { queryClient } from './queryClient';
import './index.css';

const Devtools = import.meta.env.DEV
  ? React.lazy(() =>
      import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools })),
    )
  : null;

const App = () => {
  useVisitCounter();
  return <Book />;
};

const render = () =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
            {Devtools && (
              <React.Suspense fallback={null}>
                <Devtools initialIsOpen={false} buttonPosition="bottom-right" />
              </React.Suspense>
            )}
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  );

// First find out which other tabs are open: whether a note opens with text that was left on this
// device depends on it. This takes a moment, not a request.
watchDrafts();
void joinTabs(async () => {
  await flushAll();
  return hasUnsavedHere();
}).finally(render);
