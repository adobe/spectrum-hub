import { getConfig, getMetadata } from '../ak.js';
import { getData } from './data-store.js';

const SITE_ORIGIN = 'https://spectrum.adobe.com';
const SCRIPT_ID = 'site-structured-data';

function containsWebPage(data) {
  if (Array.isArray(data)) { return data.some(containsWebPage); }
  if (!data || typeof data !== 'object') { return false; }
  return [data['@type']].flat().includes('WebPage') || containsWebPage(data['@graph']);
}

async function getLastModified(pathname) {
  let endpoint = '/query-index.json';
  let offset = 0;
  while (endpoint) {
    const index = await getData(endpoint);
    if (!Array.isArray(index?.data)) {
      getConfig().log(new Error(`Could not load query index for structured data: ${endpoint}`));
      return undefined;
    }

    const page = index.data.find((entry) => entry?.path === pathname);
    if (page) { return page.lastModified; }

    const nextOffset = Number(index.offset ?? offset) + index.data.length;
    if (!(nextOffset > offset && nextOffset < index.total)) { return undefined; }
    offset = nextOffset;
    endpoint = `/query-index.json?offset=${offset}`;
  }
  return undefined;
}

export default async function addStructuredData() {
  if (/\bnoindex\b/i.test(getMetadata('robots') || '')) { return; }
  const existing = document.head.querySelectorAll('script[type="application/ld+json"]');
  const skip = [...existing].some((script) => {
    try {
      return containsWebPage(JSON.parse(script.textContent));
    } catch (cause) {
      getConfig().log(new Error('Invalid authored JSON-LD; skipping page structured data.', { cause }));
      return true;
    }
  });
  if (skip) { return; }

  let canonical;
  try {
    canonical = new URL(
      document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')
        || window.location.pathname,
      SITE_ORIGIN,
    );
    if (!['http:', 'https:'].includes(canonical.protocol)) {
      throw new TypeError('Canonical URL must use HTTP or HTTPS.');
    }
  } catch (cause) {
    getConfig().log(new Error('Invalid canonical URL for structured data.', { cause }));
    return;
  }

  const url = `${SITE_ORIGIN}${canonical.pathname}`;
  const page = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': url,
    url,
    name: document.title.trim(),
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
  };
  const description = getMetadata('description')?.trim();
  if (description) { page.description = description; }

  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(page);
  document.head.append(script);

  const lastModified = await getLastModified(canonical.pathname);
  if (typeof lastModified !== 'number' && typeof lastModified !== 'string') { return; }
  const seconds = Number(lastModified);
  if (!Number.isFinite(seconds) || seconds <= 0) { return; }
  const modified = new Date(seconds * 1000);
  if (Number.isNaN(modified.getTime())) { return; }

  page.dateModified = modified.toISOString();
  script.textContent = JSON.stringify(page);
}
