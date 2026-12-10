import normalizeHeadingId, { toHeadingId } from './heading-id.js';
import getTabPanels from './tab-panels.js';

const HEADINGS = 'h1, h2, h3, h4, h5, h6';

export default function prepareTabHeadingIds(root, reportError) {
  const prefixes = new Map();
  root.querySelectorAll('.tabs').forEach((block) => {
    const config = getTabPanels(block, reportError);
    if (!config) { return; }
    config.groups.forEach((group, index) => {
      const prefix = toHeadingId(config.labels[index]);
      group.forEach((section) => {
        section.querySelectorAll(HEADINGS).forEach((heading) => {
          if (!prefixes.has(heading)) { prefixes.set(heading, []); }
          prefixes.get(heading).push(prefix);
        });
      });
    });
  });

  const headings = [...root.querySelectorAll(HEADINGS)];
  const usedIds = new Set(
    [...(root.ownerDocument ?? root).querySelectorAll('[id]')]
      .filter((element) => !prefixes.has(element))
      .map((element) => element.id),
  );
  headings.filter((heading) => !prefixes.has(heading)).forEach((heading) => {
    usedIds.add(normalizeHeadingId(heading.id) || toHeadingId(heading.textContent));
  });

  const ids = new Map();
  headings.filter((heading) => prefixes.has(heading)).forEach((heading) => {
    const base = [...prefixes.get(heading), toHeadingId(heading.textContent)].filter(Boolean).join('-');
    let id = base;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    heading.id = id;
    usedIds.add(id);
    ids.set(heading, id);
  });
  return ids;
}
