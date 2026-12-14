/**
 * Generates llms.txt (llmstxt.org) from the published query index.
 *
 * Run: node tools/llms/generate.js [--dry-run] [--out <path>]
 *
 * The same shape as tools/indexer: this module is the shell that talks to the
 * origin and the filesystem, and llms-txt.js holds the transforms. It reuses
 * the indexer's aem-client for the origin read, so retry and rate-limit
 * behaviour is defined in one place.
 *
 * Reads from aem.live directly, which serves the *unfiltered* index — the edge
 * lambda's audience filtering never runs on this path. llms-txt.js drops the
 * private rows; see its header.
 */

import { writeFile } from 'node:fs/promises';
import { createClient } from '../indexer/aem-client.js';
import { DEFAULT_SITE_ORIGIN } from '../indexer/config.js';
import { generateLlmsTxt, publicRows } from './llms-txt.js';

/** Where the links point. The origin above is where the content is read from. */
export const DEFAULT_PUBLIC_ORIGIN = 'https://spectrum.adobe.com';

/** Default output, relative to the working directory the script is run from. */
export const DEFAULT_OUT = 'llms.txt';

/**
 * @param {string[]} argv arguments after the script name
 * @returns {{dryRun: boolean, out: string}} parsed options
 * @throws {Error} on an unrecognized argument or a missing --out value
 */
export function parseArgs(argv) {
  const options = { dryRun: false, out: DEFAULT_OUT };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--out') {
      i += 1;
      if (i >= argv.length) { throw new Error('--out needs a path'); }
      options.out = argv[i];
    } else {
      throw new Error(`Unrecognized argument: ${arg}`);
    }
  }

  return options;
}

/**
 * Read the index and render the document.
 *
 * Fails on an empty result rather than writing an index with no pages in it: a
 * throttled or misconfigured origin would otherwise produce a well-formed file
 * that the commit step would publish over the real one.
 *
 * @param {object} options `client` (an aem-client) and `origin` for the links
 * @returns {Promise<{txt: string, pages: number}>} the document and its page count
 * @throws {Error} when the index yields no public pages
 */
export async function buildLlmsTxt({ client, origin }) {
  const rows = await client.fetchQueryIndex();
  const published = publicRows(rows);
  if (!published.length) {
    throw new Error(
      `Refusing to write llms.txt: no public pages in the query index (${rows.length} rows read).`,
    );
  }
  return { txt: generateLlmsTxt(rows, { origin }), pages: published.length };
}

/**
 * @param {string[]} argv arguments after the script name
 * @param {object} env the environment to read overrides from
 * @returns {Promise<void>}
 */
export async function main(argv = process.argv.slice(2), env = process.env) {
  const { dryRun, out } = parseArgs(argv);
  const siteOrigin = (env.SITE_ORIGIN || DEFAULT_SITE_ORIGIN).replace(/\/$/, '');
  const origin = (env.PUBLIC_ORIGIN || DEFAULT_PUBLIC_ORIGIN).replace(/\/$/, '');

  const client = createClient({ siteOrigin });
  const { txt, pages } = await buildLlmsTxt({ client, origin });

  if (dryRun) {
    process.stdout.write(txt);
    process.stderr.write(`\nDry run: ${pages} pages, not written.\n`);
    return;
  }

  await writeFile(out, txt, 'utf8');
  process.stderr.write(`Wrote ${out} (${pages} pages) from ${siteOrigin}.\n`);
}

if (import.meta.filename === process.argv[1]) {
  await main();
}
