import React from 'react';

type Toast = { id: number; title: string; description?: string; leaving?: boolean };
// How long a message takes to leave; matches .toast in styles/motion.css
const LEAVE_MS = 200;

type Show = (toast: { title: string; description?: string; duration?: number }) => void;

const ToastContext = React.createContext<Show | null>(null);
let nextId = 1;

export const ToastProvider = ({ children }: { children: React.ReactNode }) => {
  const [toasts, setToasts] = React.useState<Toast[]>([]);

  const show = React.useCallback<Show>((toast) => {
    const id = nextId++;
    // Long enough to read: a second and a half, plus the length of the text
    const words = `${toast.title} ${toast.description ?? ''}`.split(' ').length;
    const duration = toast.duration ?? 1500 + words * 300;
    setToasts((all) => [...all.slice(-2), { ...toast, id }]);
    window.setTimeout(
      () => setToasts((all) => all.map((t) => (t.id === id ? { ...t, leaving: true } : t))),
      duration,
    );
    window.setTimeout(
      () => setToasts((all) => all.filter((t) => t.id !== id)),
      duration + LEAVE_MS,
    );
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            data-leaving={t.leaving || undefined}
            className="toast max-w-md rounded-lg bg-cloth-spine px-4 py-3 text-[0.9375rem] text-cloth-ink shadow-xl"
          >
            <span className="font-semibold">{t.title}</span>
            {t.description && <span className="text-cloth-soft"> {t.description}</span>}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = (): Show => {
  const show = React.useContext(ToastContext);
  if (!show) throw new Error('useToast must be used within ToastProvider');
  return show;
};
