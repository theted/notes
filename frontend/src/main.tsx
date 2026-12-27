import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import Home from './pages/Home';
import NoteDetail from './pages/NoteDetail';
import Splash from './pages/Splash';
import Aurora from './components/Aurora';
import { AuthProvider } from './auth/AuthContext';
import RequireAuth from './auth/RequireAuth';
import useVisitCounter from './hooks/useVisitCounter';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './queryClient';
const ReactQueryDevtoolsLazy = React.lazy(() =>
  import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools })),
);
import 'highlight.js/styles/github-dark.css';
import './index.css';
import { ToastProvider } from './components/ui/toast';

const Routed = () => {
  const location = useLocation();
  useVisitCounter();
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>{location.pathname !== '/login' && <Aurora key="aurora" />}</AnimatePresence>
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          <Route path="/login" element={<Splash />} />
          <Route
            path="/"
            element={
              <RequireAuth>
                <Home />
              </RequireAuth>
            }
          />
          <Route
            path="/notes/:id"
            element={
              <RequireAuth>
                <NoteDetail />
              </RequireAuth>
            }
          />
        </Routes>
      </AnimatePresence>
    </MotionConfig>
  );
};

const AppRoutes = () => (
  <BrowserRouter>
    <Routed />
  </BrowserRouter>
);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="dark">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <AppRoutes />
            {import.meta.env.DEV ? (
              <React.Suspense fallback={null}>
                <ReactQueryDevtoolsLazy initialIsOpen={false} position="bottom-right" />
              </React.Suspense>
            ) : null}
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </div>
  </React.StrictMode>,
);
