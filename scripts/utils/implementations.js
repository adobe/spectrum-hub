/**
 * Source of truth for the web implementations the platform surfaces expose.
 *
 * Adding a new web implementation is intended to be a single edit here — every
 * block that lists or links implementations (picker, sitenav, related resources,
 * status table, implementation cards) imports from this file.
 *
 * For the data-extracted implementations, `id` matches both the directory under
 * `deps/` (e.g. `rsp` → `deps/rsp/`) and the source key in status-model.js, so the
 * mapping from an implementation to its data source stays obvious. `design-only`
 * has no extraction directory or status-model source — it's Figma-only.
 */

export const IMPLEMENTATIONS = [
  {
    id: 'rsp',
    label: 'React Spectrum',
    shortLabel: 'RSP',
    playground: {
      snippetDir: 'deps/rsp/playground/snippets',
      snippetExt: 'jsx',
      tagPattern: '{Pascal}',
    },
  },
  {
    id: 'swc',
    label: 'Spectrum Web Components',
    shortLabel: 'SWC',
    playground: {
      snippetDir: 'deps/swc/playground/snippets',
      snippetExt: 'html',
      tagPattern: 'swc-{slug}',
    },
  },
  { id: 'design-only', label: 'Design only', shortLabel: 'Figma' },
];

/**
 * The combined, all-implementations view option. This is a picker/view concept,
 * not a data source — never pass its id to status-model or a data fetch.
 */
export const ALL_OPTION = { id: 'all', label: 'All' };

/**
 * @param {string} id
 * @returns {{ id: string, label: string, shortLabel: string } | null}
 */
export function getImplementationById(id) {
  return IMPLEMENTATIONS.find((impl) => impl.id === id) || null;
}

/**
 * @param {string} currentId
 * @returns {{ id: string, label: string, shortLabel: string }[]}
 */
export function getOtherImplementations(currentId) {
  return IMPLEMENTATIONS.filter((impl) => impl.id !== currentId);
}

/**
 * How the playground renders this implementation, or null when it has none.
 *
 * `tagPattern` interpolates `{Pascal}` (ActionButton) or `{slug}` (action-button)
 * to give the element name the code disclosure prints.
 *
 * Null means no playground. Design-only has no live preview; retired ios/android
 * image playgrounds are not registered.
 *
 * @param {string} id
 * @returns {{ snippetDir: string, snippetExt: string, tagPattern: string } | null}
 */
export function getPlaygroundConfig(id) {
  return getImplementationById(id)?.playground ?? null;
}
