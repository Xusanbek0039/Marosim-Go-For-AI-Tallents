// "Ilovani yuklab olish": opens the dialog with both Android APKs, shows their sizes, and tells the
// MG loader the page is ready.
(() => {
  'use strict';
  const dialog = document.getElementById('download-dialog');
  document.querySelectorAll('.download-trigger').forEach((button) => button.addEventListener('click', (e) => {
    e.preventDefault();
    const menu = document.getElementById('mobile-menu');
    if (menu && !menu.hidden) document.getElementById('menu-button')?.click();
    dialog.showModal();
  }));
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  const sizes = {};
  document.querySelectorAll('[data-size]').forEach((label) => {
    const file = label.dataset.size;
    sizes[file] ??= fetch(`/downloads/${file}`, { method: 'HEAD' })
      .then((r) => (r.ok ? Number(r.headers.get('content-length')) : 0)).catch(() => 0);
    sizes[file].then((n) => { if (n) label.textContent = `APK · ${(n / 1048576).toFixed(1)} MB`; });
  });

  const ready = () => window.MGLoader && window.MGLoader.ready();
  if (document.readyState === 'complete') ready(); else addEventListener('load', ready);
})();
