export function getTabsMetadata(el) {
  const row = [...el.children].findLast((candidate) => (
    candidate.children[0]?.textContent.trim().toLowerCase() === 'tabs'
  ));
  if (!row) { return []; }
  return row.children[1].textContent.trim().toLowerCase().split(',').map((value) => (
    value.replace(/[^0-9a-z]/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
  ));
}

function getPanelSections(sections, fail) {
  const groups = [];
  for (const section of sections) {
    const metadata = [...section.querySelectorAll(':scope > .block-content > .section-metadata, :scope > .section-metadata')]
      .flatMap(getTabsMetadata);
    const classes = [...section.classList]
      .filter((name) => name.startsWith('tabs-'))
      .map((name) => name.slice('tabs-'.length));
    const markers = [...metadata, ...classes];
    if (markers.some((marker) => marker !== 'start' && marker !== 'end')) {
      return fail('Tabs section metadata only supports "start" and "end".');
    }
    if (markers.includes('start')) { groups.push([]); }
    if (groups.length) { groups.at(-1).push(section); }
    if (markers.includes('end')) {
      if (groups.length) { return groups; }
      return fail('Tabs section metadata requires a "start" before "end".');
    }
  }
  if (!groups.length) { return sections.map((section) => [section]); }
  return fail('Tabs section metadata requires an "end" on the final section of the group.');
}

export default function getTabPanels(el, reportError = (message) => { throw new Error(message); }) {
  const fail = (message) => {
    reportError(message, el);
    return null;
  };
  const parent = el.closest('.fragment-content, main');
  const currSection = parent && [...parent.children].find((child) => child.contains(el));
  if (!currSection || (el.closest('.section') && el.closest('.section') !== currSection)) {
    return fail('Tabs must be inside a section of main or a fragment.');
  }

  const decorated = el.querySelector('swc-tabs');
  if (decorated) {
    return {
      labels: [...decorated.children].filter((child) => child.matches('swc-tab'))
        .map((tab) => tab.textContent.trim()),
      groups: [...decorated.children].filter((child) => child.matches('swc-tab-panel'))
        .map((panel) => [...panel.children]),
    };
  }
  const list = el.querySelector('ul');
  if (!list) {
    return fail('Please add an unordered list of tab items to the tabs block.');
  }
  const labels = [...list.querySelectorAll(':scope > li')]
    .map((item) => item.textContent.trim());
  const siblings = [...parent.children].filter((child) => (
    child.localName === 'div' && (child.children.length || child.textContent.trim())
  ));
  const following = siblings.slice(siblings.indexOf(currSection) + 1);
  const nextTabs = following.findIndex((section) => section.querySelector(':scope > .block-content > .tabs, :scope > .tabs'));
  const sections = nextTabs === -1 ? following : following.slice(0, nextTabs);
  const groups = getPanelSections(sections, fail);
  if (!groups) { return null; }
  if (!labels.length || labels.some((label) => !label) || labels.length !== groups.length) {
    return fail('Tabs require one nonempty tab item for each tab panel. Please add a list to the tabs block.');
  }
  return { labels, groups };
}
