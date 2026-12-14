import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// workers/ is a self-contained deployable, so this crosses a package boundary
// that production code deliberately does not cross. The test crosses it on
// purpose: it is what pins this tool's privacy policy and URL shapes to the
// edge gate that actually enforces them, and a copy of the gate here would
// defeat the point of the check.
/* eslint-disable import/no-relative-packages */
import {
  PRIVATE_DENY_EXACT,
  PRIVATE_DENY_PREFIX,
  getCanonicalPagePath,
} from '../../workers/website-lambda/lib/gate.js';
/* eslint-enable import/no-relative-packages */
import {
  PRIVATE_PATH_EXACT,
  PRIVATE_PATH_PREFIXES,
  generateLlmsTxt,
  markdownPath,
  publicRows,
} from '../../tools/llms/llms-txt.js';

const ORIGIN = 'https://spectrum.adobe.com';

describe('publicRows', () => {
  it('drops rows the page marked audience: private', () => {
    const rows = [
      { path: '/foundations/color', title: 'Color' },
      { path: '/support/faqs', title: 'FAQs', audience: 'private' },
    ];
    assert.deepEqual(publicRows(rows).map((r) => r.path), ['/foundations/color']);
  });

  it('drops rows under a private path prefix', () => {
    const rows = [
      { path: '/foundations/color', title: 'Color' },
      { path: '/drafts/new-thing', title: 'New thing' },
    ];
    assert.deepEqual(publicRows(rows).map((r) => r.path), ['/foundations/color']);
  });

  it('drops rows with no usable path', () => {
    const rows = [{ path: '/foundations/color', title: 'Color' }, { title: 'Orphan' }, {}];
    assert.deepEqual(publicRows(rows).map((r) => r.path), ['/foundations/color']);
  });
});

describe('markdownPath', () => {
  it('appends .md to an ordinary page path', () => {
    assert.equal(markdownPath('/foundations/color'), '/foundations/color.md');
  });

  it('addresses a folder index as index.md', () => {
    assert.equal(markdownPath('/foundations/'), '/foundations/index.md');
    assert.equal(markdownPath('/'), '/index.md');
  });

  // The edge gate maps a .md request back to the page it must read the audience
  // from. If these two disagree, llms.txt points at URLs the gate resolves to a
  // different page — or to none, which is a 404 for every crawler.
  it('round-trips through the edge gate for every published path shape', () => {
    for (const path of ['/foundations/color', '/a/b/c', '/', '/foundations/']) {
      assert.equal(getCanonicalPagePath(markdownPath(path)), path, path);
    }
  });
});

describe('generateLlmsTxt', () => {
  const rows = [
    { path: '/foundations/color', title: 'Color', description: 'Using color.' },
    { path: '/getting-started/introduction', title: 'Introduction', description: 'Start here.' },
    { path: '/foundations/behavior/motion', title: 'Motion' },
  ];

  it('writes the llmstxt.org document, grouped and linked to the markdown twins', () => {
    assert.equal(generateLlmsTxt(rows, { origin: ORIGIN }), [
      '# Spectrum',
      '',
      "> Adobe's design system. This index links each page to its Markdown twin,",
      '> the same content the HTML page serves, without the page chrome.',
      '',
      '## Resources',
      '',
      `- [Documentation](${ORIGIN}): The full site, with live examples`,
      `- [sitemap.xml](${ORIGIN}/sitemap.xml): Every public page`,
      '',
      '## Getting started',
      '',
      `- [Introduction](${ORIGIN}/getting-started/introduction.md): Start here.`,
      '',
      '## Foundations',
      '',
      `- [Color](${ORIGIN}/foundations/color.md): Using color.`,
      `- [Motion](${ORIGIN}/foundations/behavior/motion.md)`,
      '',
    ].join('\n'));
  });

  it('excludes private rows from the document', () => {
    const withPrivate = [...rows, { path: '/support/faqs', title: 'FAQs', audience: 'private' }];
    const txt = generateLlmsTxt(withPrivate, { origin: ORIGIN });
    assert.ok(!txt.includes('FAQs'), 'private title leaked');
    assert.ok(!txt.includes('/support/faqs'), 'private path leaked');
  });

  // The output is committed, so a run that reorders equivalent rows would show
  // up as a diff on every cron tick and bury real content changes.
  it('is stable regardless of the order rows arrive in', () => {
    const reversed = [...rows].reverse();
    assert.equal(
      generateLlmsTxt(reversed, { origin: ORIGIN }),
      generateLlmsTxt(rows, { origin: ORIGIN }),
    );
  });

  it('keeps a description to a single line', () => {
    const multiline = [{ path: '/a', title: 'A', description: 'One.\nTwo.\n\nThree.' }];
    const txt = generateLlmsTxt(multiline, { origin: ORIGIN });
    assert.ok(txt.includes(`- [A](${ORIGIN}/a.md): One. Two. Three.`), txt);
  });
});

describe('private path lists', () => {
  // The CI generator reads the AEM origin directly, which applies none of the
  // edge gate's filtering. These lists are this tool's own copy of that policy;
  // if the gate gains a private section and this tool does not, llms.txt would
  // publish it. Pinning them together makes that drift a failing test.
  it('match the edge gate deny lists', () => {
    assert.deepEqual(PRIVATE_PATH_PREFIXES, PRIVATE_DENY_PREFIX);
    assert.deepEqual(PRIVATE_PATH_EXACT, PRIVATE_DENY_EXACT);
  });
});
