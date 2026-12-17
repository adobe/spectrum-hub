import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildLlmsTxt, parseArgs } from '../../tools/llms/generate.js';

/** Stands in for the aem-client: returns canned rows, records that it was asked. */
function fakeClient(rows) {
  const calls = [];
  return {
    calls,
    async fetchQueryIndex() {
      calls.push('fetchQueryIndex');
      return rows;
    },
  };
}

describe('parseArgs', () => {
  it('defaults to writing llms.txt at the repository root', () => {
    const { dryRun, out } = parseArgs([]);
    assert.equal(dryRun, false);
    assert.equal(out, 'llms.txt');
  });

  it('accepts --dry-run and --out', () => {
    const args = parseArgs(['--dry-run', '--out', 'tmp/llms.txt']);
    assert.equal(args.dryRun, true);
    assert.equal(args.out, 'tmp/llms.txt');
  });

  // A typo should stop the run rather than silently generate with defaults and
  // commit a file the operator did not ask for.
  it('rejects an unrecognized argument', () => {
    assert.throws(() => parseArgs(['--drynrun']), /--drynrun/);
  });

  it('rejects --out without a value', () => {
    assert.throws(() => parseArgs(['--out']), /--out/);
  });
});

describe('buildLlmsTxt', () => {
  it('renders the document from the origin query index', async () => {
    const client = fakeClient([
      { path: '/foundations/color', title: 'Color', description: 'Using color.' },
    ]);
    const { txt } = await buildLlmsTxt({ client, origin: 'https://spectrum.adobe.com' });
    assert.deepEqual(client.calls, ['fetchQueryIndex']);
    assert.ok(txt.startsWith('# Spectrum\n'), txt.slice(0, 40));
    assert.ok(txt.includes('- [Color](https://spectrum.adobe.com/foundations/color.md): Using color.'));
  });

  // The run logs this count, so it has to be pages — not every list item, which
  // would silently include the fixed Resources links and overstate the site.
  it('reports the number of pages, not the number of links', async () => {
    const client = fakeClient([
      { path: '/foundations/color', title: 'Color' },
      { path: '/getting-started/introduction', title: 'Introduction' },
      { path: '/support/faqs', title: 'FAQs', audience: 'private' },
    ]);
    const { pages } = await buildLlmsTxt({ client, origin: 'https://spectrum.adobe.com' });
    assert.equal(pages, 2);
  });

  // An empty or broken index would otherwise render a valid-looking document
  // with no pages in it, and the commit step would publish that over the real
  // one. Nothing about a zero-page site is a normal steady state here.
  it('refuses to build a document with no public pages', async () => {
    await assert.rejects(
      buildLlmsTxt({ client: fakeClient([]), origin: 'https://spectrum.adobe.com' }),
      /no public pages/i,
    );
  });

  it('refuses when every row turned out to be private', async () => {
    const rows = [{ path: '/a', title: 'A', audience: 'private' }];
    await assert.rejects(
      buildLlmsTxt({ client: fakeClient(rows), origin: 'https://spectrum.adobe.com' }),
      /no public pages/i,
    );
  });
});
