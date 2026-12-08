import { getConfig } from '../../scripts/ak.js';
import { PAGE_NAV_REVEAL_EVENT } from '../../scripts/utils/nav-events.js';
import getTabPanels from '../../scripts/utils/tab-panels.js';
import prepareTabHeadingIds from '../../scripts/utils/tab-heading-ids.js';
import { isPlainAnchorClick, navigateToHeading } from '../../scripts/utils/anchor-navigation.js';
import '../../deps/swc/components/dist/index.js';

const { log } = getConfig();

let headingNavigationStarted = false;

function getTabHeading(hash) {
  const target = document.getElementById(hash.slice(1));
  return target?.matches('h1, h2, h3, h4, h5, h6') && target.closest('swc-tab-panel')
    ? target : null;
}

function startHeadingNavigation() {
  if (headingNavigationStarted) { return; }
  headingNavigationStarted = true;
  document.addEventListener('click', (event) => {
    if (!isPlainAnchorClick(event)) { return; }
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')
      || link.origin !== window.location.origin || link.pathname !== window.location.pathname
      || link.search !== window.location.search || !link.hash) { return; }
    const target = getTabHeading(link.hash);
    if (!target) { return; }
    event.preventDefault();
    window.history.pushState(null, '', link.hash);
    navigateToHeading(target);
  });
  window.addEventListener('popstate', () => {
    const target = getTabHeading(window.location.hash);
    // Page-nav owns history for the headings it has prepared, even below its desktop breakpoint.
    if (target && !target.classList.contains('page-nav-target')) {
      navigateToHeading(target);
    }
  });
}

export default async function init(el) {
  const config = getTabPanels(el, log);
  if (!config) { return; }
  const { labels, groups } = config;
  const list = el.querySelector('ul');
  let root = el.closest('.fragment-content, main');
  while (root.parentElement?.closest('.fragment-content, main')) {
    root = root.parentElement.closest('.fragment-content, main');
  }
  prepareTabHeadingIds(root, log);

  const tabs = document.createElement('swc-tabs');
  tabs.setAttribute('accessible-label', el.getAttribute('aria-label') || 'Content tabs');
  const hashTarget = document.getElementById(window.location.hash.slice(1));
  const selectedIndex = Math.max(0, groups.findIndex(
    (group) => group.some((section) => section.contains(hashTarget)),
  ));
  tabs.selected = `tab-${selectedIndex + 1}`;

  const panels = groups.map((group, index) => {
    const tab = document.createElement('swc-tab');
    tab.tabId = `tab-${index + 1}`;
    tab.textContent = labels[index];
    tabs.append(tab);

    const panel = document.createElement('swc-tab-panel');
    panel.tabId = tab.tabId;
    panel.selected = index === selectedIndex;
    panel.append(...group);
    return panel;
  });
  tabs.append(...panels);
  tabs.addEventListener(PAGE_NAV_REVEAL_EVENT, (event) => {
    const panel = panels.find((candidate) => candidate.contains(event.target));
    if (!panel) { return; }
    tabs.selected = panel.tabId;
    event.detail.waitUntil(tabs.updateComplete);
  });
  list.replaceWith(tabs);
  startHeadingNavigation();
  await tabs.updateComplete;
}
