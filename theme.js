// Runs before the first paint so the page never flashes the wrong theme.
(function () {
  let saved = null;
  try { saved = localStorage.getItem('ea-theme'); } catch {}
  const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = saved === 'dark' || saved === 'light' ? saved : system;
})();
