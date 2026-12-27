import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './auth/AuthContext';
import Book from './components/Book';
import { ToastProvider } from './components/toast';
import useVisitCounter from './hooks/useVisitCounter';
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
