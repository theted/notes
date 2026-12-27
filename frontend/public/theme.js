// Runs before the first paint, so a chosen theme doesn't flash the other one. Without a choice the
// page follows the system (color-scheme in src/index.css). Kept as a file: the CSP allows no
// inline scripts.
try {
  const theme = localStorage.getItem('notes-theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {}
