import { getConfig } from '../ak.js';

export default function loadStyles(path) {
  const { href } = new URL(path, getConfig().codeBase);
  const existing = [...document.querySelectorAll('link[rel="stylesheet"]')]
    .find((link) => link.href === href);
  if (existing?.sheet) { return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    const link = existing || document.createElement('link');
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', () => reject(new Error(`Could not load stylesheet: ${path}`)), { once: true });
    if (!existing) {
      link.rel = 'stylesheet';
      link.href = href;
      document.head.append(link);
    }
  });
}
