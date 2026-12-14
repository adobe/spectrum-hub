/**
 * Pure transforms that turn query-index rows into an llms.txt document
 * (llmstxt.org), matching the format React Spectrum and Spectrum Web Components
 * already publish. No fetch or filesystem access here — index.js is the shell
 * that reads the origin and writes the file.
 *
 * Privacy is this module's job, not the origin's. The generator reads
 * query-index.json straight from aem.live, which applies none of the filtering
 * the edge lambda does for anonymous visitors, so every private row arrives
 * intact and must be dropped here before anything is published.
 */

/**
 * Private sections, matched by prefix. The edge gate
 * (workers/website-lambda/lib/gate.js) owns this policy; this is a deliberate
 * copy, because workers/ is a self-contained deployable that the rest of the
 * repository does not import at runtime. A test pins the two together so a
 * section added to the gate alone fails the build instead of leaking.
 */
export const PRIVATE_PATH_PREFIXES = ['/drafts/'];

/** Private exact paths, same ownership as PRIVATE_PATH_PREFIXES. */
export const PRIVATE_PATH_EXACT = [];

/**
 * Headings for the top-level sections, in the order a reader meets the site.
 * A section not listed here still appears — under a heading derived from its
 * path segment, after the known ones — so new content is never silently
 * dropped just because this map has not caught up.
 */
const SECTION_HEADINGS = new Map([
  ['getting-started', 'Getting started'],
  ['foundations', 'Foundations'],
  ['content', 'Content'],
  ['components', 'Components'],
  ['web', 'Web'],
  ['mobile', 'Mobile'],
  ['platform', 'Platform'],
  ['platforms', 'Platforms'],
  ['intelligence', 'Intelligence'],
  ['support', 'Support'],
]);

/** Top-level path segment a row belongs to, e.g. '/a/b/c' -> 'a'. */
const sectionOf = (path) => path.split('/').filter(Boolean)[0] || 'root';

/** 'design-data' -> 'Design data', for a section SECTION_HEADINGS does not name. */
const headingFor = (slug) => SECTION_HEADINGS.get(slug)
  ?? slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

/**
 * Collapse a description onto one line. Query-index descriptions are page text,
 * so they can carry newlines; a bare newline would end the list item and break
 * the rest of the section out of the list.
 */
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/**
 * The markdown twin AEM serves for a page path. Inverse of the edge gate's
 * getCanonicalPagePath: a folder index is addressed as `index.md` inside the
 * folder, every other page by appending `.md`. A test round-trips the two so
 * llms.txt cannot point at a URL the gate resolves elsewhere.
 * @param {string} path a page path, e.g. '/foundations/color'
 * @returns {string} the path of its markdown twin
 */
export function markdownPath(path) {
  return path.endsWith('/') ? `${path}index.md` : `${path}.md`;
}

/**
 * Rows an anonymous visitor may see, in input order. Fails closed on a row
 * without a usable path: an entry whose destination cannot be checked against
 * the deny lists is dropped rather than published unchecked.
 * @param {object[]} rows query-index.json rows
 * @returns {object[]} the public subset
 */
export function publicRows(rows) {
  return rows.filter((row) => {
    if (!row || typeof row.path !== 'string' || row.path === '') { return false; }
    if (row.audience === 'private') { return false; }
    if (PRIVATE_PATH_EXACT.includes(row.path)) { return false; }
    return !PRIVATE_PATH_PREFIXES.some((prefix) => row.path.startsWith(prefix));
  });
}

/** One llms.txt entry: `- [Title](url): description`, the suffix only when there is one. */
function entryLine(row, origin) {
  const title = oneLine(row.title) || row.path;
  const description = oneLine(row.description);
  const url = `${origin}${markdownPath(row.path)}`;
  return description ? `- [${title}](${url}): ${description}` : `- [${title}](${url})`;
}

/**
 * Render the llms.txt document for a set of query-index rows.
 *
 * Private rows are removed here rather than by the caller, so there is one way
 * to build this file and it is the filtered one.
 *
 * Output is a pure function of the rows' content: sections run in
 * SECTION_HEADINGS order then alphabetically, entries within a section by title
 * then path. The file is committed, so an unstable order would produce a diff
 * on every scheduled run and hide the real content changes.
 *
 * @param {object[]} rows query-index.json rows, public and private alike
 * @param {object} options `origin`, the public site origin with no trailing slash
 * @returns {string} the llms.txt document, newline-terminated
 */
export function generateLlmsTxt(rows, { origin }) {
  const sections = new Map();
  for (const row of publicRows(rows)) {
    const slug = sectionOf(row.path);
    if (!sections.has(slug)) { sections.set(slug, []); }
    sections.get(slug).push(row);
  }

  const known = [...SECTION_HEADINGS.keys()].filter((slug) => sections.has(slug));
  const extra = [...sections.keys()].filter((slug) => !SECTION_HEADINGS.has(slug)).sort();

  const lines = [
    '# Spectrum',
    '',
    "> Adobe's design system. This index links each page to its Markdown twin,",
    '> the same content the HTML page serves, without the page chrome.',
    '',
    '## Resources',
    '',
    `- [Documentation](${origin}): The full site, with live examples`,
    `- [sitemap.xml](${origin}/sitemap.xml): Every public page`,
  ];

  for (const slug of [...known, ...extra]) {
    const byTitleThenPath = (a, b) => oneLine(a.title).localeCompare(oneLine(b.title))
      || a.path.localeCompare(b.path);
    const entries = sections.get(slug).slice().sort(byTitleThenPath);
    lines.push('', `## ${headingFor(slug)}`, '', ...entries.map((row) => entryLine(row, origin)));
  }

  return `${lines.join('\n')}\n`;
}
