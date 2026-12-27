import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext';

const PIXEL = 'https://visits.sundbergsolutions.se/v.gif?s=notes';

// Counts a view on the shared visit counter for each route. Only the first view sends
// document.referrer: it stays the same through client-side navigation, so sending it again would
// count one referral per page. Each view has its own number (n), because Chromium fetches an image
// URL only once per page; the counter ignores it. Views count only on notes.sundbergsolutions.se.
const useVisitCounter = () => {
  const { pathname } = useLocation();
  const { isAuthed } = useAuth();
  const views = useRef(0);
  // Book sends signed-out visitors on to /login at once, and signed-in ones away from it; count
  // only the page they land on
  const redirecting = isAuthed === (pathname === '/login');

  useEffect(() => {
    if (redirecting) return;
    views.current += 1;
    const referrer = views.current === 1 ? `&r=${encodeURIComponent(document.referrer)}` : '';
    new Image().src = `${PIXEL}${referrer}&n=${views.current}`;
  }, [pathname, redirecting]);
};

export default useVisitCounter;
