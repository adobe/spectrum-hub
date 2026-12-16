import { parse } from 'node-html-parser';
import { test, expect } from './page-errors.js';

const INDEX_ORIGIN = 'https://main--spectrum-hub--adobe.aem.live';

function containsWebPage(data) {
  if (Array.isArray(data)) { return data.some(containsWebPage); }
  if (!data || typeof data !== 'object') { return false; }
  return [data['@type']].flat().includes('WebPage') || containsWebPage(data['@graph']);
}

function needsGeneratedPage(html, pathname) {
  const head = parse(html).querySelector('head');
  expect(head, `${pathname} must have an authored head`).not.toBeNull();
  const robots = head.querySelector('meta[name="robots"]')?.getAttribute('content') || '';
  if (/\bnoindex\b/i.test(robots)) { return false; }
  const canonical = head.querySelector('link[rel="canonical"]')?.getAttribute('href');
  if (canonical && new URL(canonical, INDEX_ORIGIN).pathname !== pathname) { return false; }
  return !head.querySelectorAll('script[type="application/ld+json"]')
    .some((script) => containsWebPage(JSON.parse(script.textContent)));
}

test('indexed modification dates appear in generated page data', async ({ page, request }) => {
  test.setTimeout(180_000);
  let offset = 0;
  let checkedPages = 0;

  while (true) {
    const indexURL = new URL('/query-index.json', INDEX_ORIGIN);
    if (offset > 0) { indexURL.searchParams.set('offset', String(offset)); }
    const response = await request.get(indexURL.href);
    expect(response.ok(), `${indexURL.href} returned ${response.status()}`).toBe(true);
    const index = await response.json();
    expect(Array.isArray(index.data), `${indexURL.href} must contain index rows`).toBe(true);
    expect(index.offset, 'upstream index must honor the requested offset').toBe(offset);
    expect(Number.isInteger(index.total), 'upstream index must report its total').toBe(true);

    const candidates = index.data.filter((row) => {
      if (!row || row.audience === 'private'
        || typeof row.path !== 'string' || !row.path.startsWith('/') || row.path.startsWith('//')) {
        return false;
      }
      const seconds = Number(row.lastModified);
      return Number.isFinite(seconds) && seconds > 0
        && !Number.isNaN(new Date(seconds * 1000).getTime());
    });
    const batchOffset = offset;

    // Sample the end of each upstream batch, not just entries from the first one.
    for (const row of candidates.reverse()) {
      const checked = await test.step(`batch ${batchOffset}: ${row.path}`, async () => {
        const pageResponse = await page.goto(row.path, { waitUntil: 'domcontentloaded' });
        expect(pageResponse?.ok(), `${row.path} must be publicly accessible`).toBe(true);
        if (!needsGeneratedPage(await pageResponse.text(), row.path)) { return false; }

        await expect.poll(
          () => page.locator('head #site-structured-data').evaluateAll((scripts) => (
            scripts.length === 1 ? JSON.parse(scripts[0].textContent).dateModified : null
          )),
          {
            timeout: 15_000,
            message: `${row.path} must publish dateModified from upstream batch ${batchOffset}`,
          },
        ).toBe(new Date(Number(row.lastModified) * 1000).toISOString());
        return true;
      });
      if (checked) {
        checkedPages += 1;
        break;
      }
    }

    const nextOffset = offset + index.data.length;
    if (nextOffset >= index.total) { break; }
    expect(nextOffset, 'upstream pagination must advance while more entries remain').toBeGreaterThan(offset);
    offset = nextOffset;
  }

  expect(checkedPages, 'the real index must provide at least one eligible page to check').toBeGreaterThan(0);
});
