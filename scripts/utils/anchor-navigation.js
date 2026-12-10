export const PAGE_NAV_REVEAL_EVENT = 'page-nav:reveal-target';

let navigationSequence = 0;

export function isPlainAnchorClick(event) {
  return !event.defaultPrevented && event.button === 0
    && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function cancelHeadingNavigation() {
  navigationSequence += 1;
}

export async function navigateToHeading(heading) {
  navigationSequence += 1;
  const sequence = navigationSequence;
  const updates = [];
  heading.dispatchEvent(new CustomEvent(PAGE_NAV_REVEAL_EVENT, {
    bubbles: true,
    detail: { waitUntil: (update) => updates.push(update) },
  }));
  if (updates.length) {
    await Promise.all(updates);
    if (sequence !== navigationSequence) { return; }
  }
  if (!heading.hasAttribute('tabindex')) { heading.tabIndex = -1; }
  heading.scrollIntoView({ block: 'start', behavior: 'instant' });
  heading.focus({ preventScroll: true });
}
