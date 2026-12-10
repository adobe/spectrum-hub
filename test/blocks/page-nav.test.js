import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { isComponentPath, shouldRenderWidget } from '../../blocks/page-nav/page-nav.js';
import { decorateAudience, loadArea, setConfig } from '../../scripts/ak.js';
import { resetComponentSliceCacheForTests } from '../../scripts/utils/component-slice.js';
import initStatus from '../../blocks/component-status/component-status.js';

const SAFE_CONFIG = {
  hostnames: ['authorkit.dev'],
  components: [],
  locales: { '': { lang: 'en' } },
};

const setSessionHint = () => {
  document.cookie = `spectrum_session_active=${Date.now() + 2 * 60 * 60 * 1000}; path=/`;
};

const clearSessionHint = () => {
  document.cookie = 'spectrum_session_active=; path=/; max-age=0';
};

function makeDOM({ h1Text = 'Page Title', h2Texts = ['Section One', 'Section Two'] } = {}) {
  const main = document.createElement('main');
  if (h1Text) {
    const h1 = document.createElement('h1');
    h1.textContent = h1Text;
    main.append(h1);
  }
  h2Texts.forEach((text) => {
    const h2 = document.createElement('h2');
    h2.textContent = text;
    main.append(h2);
  });
  document.body.append(main);
}

function mountAuthoredStatus(rows = `
  <div>
    <div><a href="/authored-code">iOS GitHub repo: Menu</a></div>
    <div><a href="https://www.figma.com/design/authored">iOS Figma: Menu</a></div>
    <div>Android code not available</div>
  </div>
`) {
  const block = document.createElement('div');
  block.className = 'component-status';
  block.innerHTML = rows;
  document.querySelector('main').append(block);
  return block;
}

// page-nav.js has no init export: a top-level IIFE builds its own <nav> and
// appends it to the body on import. Importing the module *is* the decoration,
// so every test sets up the DOM and its stubs first, then imports. A unique
// query string defeats the module cache so the IIFE re-runs each time (only
// page-nav.js itself re-executes; its dependencies stay cached).
let runCount = 0;
async function loadPageNav() {
  runCount += 1;
  await import(`../../blocks/page-nav/page-nav.js?run=${runCount}`);
  // Null below the desktop breakpoint, where the IIFE detaches the nav.
  return document.querySelector('nav.page-nav');
}

// The IIFE kicks off widget rendering without awaiting it, so an import
// resolving only means the synchronous work (TOC, ids, breakpoint) is done.
// Widget tests wait for the group the async pass appends last.
function waitForEl(root, selector, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const check = () => {
      const found = root.querySelector(selector);
      if (found) {
        resolve(found);
        return;
      }
      if (performance.now() - start > timeout) {
        reject(new Error(`timed out waiting for ${selector}`));
        return;
      }
      setTimeout(check, 10);
    };
    check();
  });
}

function waitFor(check, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const poll = () => {
      if (check()) {
        resolve();
      } else if (performance.now() - start > timeout) {
        reject(new Error('timed out waiting for condition'));
      } else {
        setTimeout(poll, 10);
      }
    };
    poll();
  });
}

/*
 * Lets pending microtasks and MutationObserver callbacks run before a test
 * asserts that nothing further changed. Not requestAnimationFrame: the full
 * concurrent suite runs pages hidden, where rAF never fires, so awaiting it
 * hangs the whole file until the runner's timeout rather than failing.
 */
function settle() {
  return new Promise((resolve) => { setTimeout(resolve, 0); });
}

// matches=true simulates the >=1200px desktop viewport where the nav renders;
// false simulates the small screens where it is removed. The captured change
// listener lets tests drive a viewport crossing.
function stubMatchMedia(sandbox, matches = false) {
  const listeners = [];
  const mql = {
    matches,
    addEventListener: (_event, cb) => listeners.push(cb),
    removeEventListener: (_event, cb) => {
      const index = listeners.indexOf(cb);
      if (index >= 0) {
        listeners.splice(index, 1);
      }
    },
    dispatch: (nextMatches) => {
      mql.matches = nextMatches;
      listeners.forEach((cb) => cb({ matches: nextMatches }));
    },
  };
  sandbox.stub(window, 'matchMedia').returns(mql);
  return mql;
}

// Replaces the real IntersectionObserver so the scroll spy can be driven
// deterministically: `trigger` invokes the captured callback with the entries
// the browser would report as headings cross the active band. The real
// observer never fires under a test's static layout, which is why the
// scroll-spy regression below went unnoticed until exercised this way.
function stubIntersectionObserver(sandbox) {
  const state = {
    cb: null, targets: [], count: 0, disconnectCount: 0,
  };
  class FakeIntersectionObserver {
    constructor(cb) { state.cb = cb; state.count += 1; }

    observe(target) { state.targets.push(target); }

    unobserve() {}

    disconnect() { state.disconnectCount += 1; }
  }
  sandbox.stub(window, 'IntersectionObserver').value(FakeIntersectionObserver);
  return {
    trigger: (entries) => state.cb(entries),
    get targets() { return state.targets; },
    get count() { return state.count; },
    get disconnectCount() { return state.disconnectCount; },
  };
}

describe('page-nav block', () => {
  let sandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    setConfig(SAFE_CONFIG);
    clearSessionHint();
    delete window.adobeIMS;
    delete window.adobeid;
  });

  afterEach(() => {
    sandbox.restore();
    clearSessionHint();
    delete window.adobeIMS;
    delete window.adobeid;
    document.body.innerHTML = '';
  });

  describe('the module builds its own nav landmark on import', () => {
    it('appends a labelled nav.page-nav to the body', async () => {
      stubMatchMedia(sandbox, true);
      makeDOM();
      const el = await loadPageNav();
      expect(el.parentElement).to.equal(document.body);
      expect(el.tagName).to.equal('NAV');
      expect(el.getAttribute('aria-label')).to.equal('On this page');
    });
  });

  describe('the nav is omitted when no h2 headings are present', () => {
    it('does not append a landmark when main has no h2 headings', async () => {
      stubMatchMedia(sandbox, true);
      makeDOM({ h2Texts: [] });
      const el = await loadPageNav();
      expect(el).to.be.null;
    });
  });

  describe('component and pattern pages without h2 headings', () => {
    let originalUrl;
    let mql;
    let observer;
    let fetchStub;

    beforeEach(() => {
      originalUrl = window.location.pathname + window.location.search + window.location.hash;
      mql = stubMatchMedia(sandbox, true);
      observer = stubIntersectionObserver(sandbox);
      setConfig({ ...SAFE_CONFIG, cdnEnv: false });
      fetchStub = sandbox.stub(window, 'fetch').resolves({
        ok: true,
        json: async () => ({
          web: {
            figma: {
              figmaSource: 'ai-toolkit', figmaFile: '3WdX799d7ptEVA6RuTESXs', figmaPageId: '1:2',
            },
          },
        }),
      });
      resetComponentSliceCacheForTests();
      makeDOM({ h2Texts: [] });
    });

    afterEach(() => {
      window.history.pushState({}, '', originalUrl);
    });

    ['/mobile/components/menus', '/web/swc/components/missing-component'].forEach((pathname) => {
      it(`keeps only Copy markdown when the automatic status slice 404s on ${pathname}`, async () => {
        fetchStub.resolves({ ok: false, status: 404 });
        window.history.pushState({}, '', pathname);
        const source = mountAuthoredStatus('');
        await initStatus(source);

        const nav = await loadPageNav();
        const group = await waitForEl(nav, '.page-nav-widgets');

        expect(source.isConnected).to.be.false;
        expect(group.querySelectorAll('a')).to.have.lengthOf(0);
        expect(group.querySelectorAll('[data-widget="copy-markdown"]')).to.have.lengthOf(1);
        expect(fetchStub.called).to.be.true;
        expect(fetchStub.callCount).to.equal(new Set(fetchStub.args.map(([url]) => url)).size);
      });
    });

    [
      '/web/swc/components/response-status',
      '/web/swc/patterns/conversational-ai/response-status',
    ].forEach((pathname) => {
      it(`renders accessible page actions and selected links on ${pathname}`, async () => {
        window.history.pushState({}, '', pathname);
        const el = await loadPageNav();
        expect(el).to.not.be.null;
        const group = await waitForEl(el, '.page-nav-widgets');
        expect(el.getAttribute('aria-label')).to.equal('Page actions');
        expect(el.querySelector(':scope > ul')).to.be.null;
        expect(observer.count).to.equal(0);
        expect([...group.querySelectorAll('[data-widget]')].map((widget) => widget.dataset.widget))
          .to.deep.equal(['copy-markdown', 'go-to-impl', 'see-in-figma']);
        expect(group.querySelector('[data-widget="go-to-impl"]').href).to.equal(
          'https://spectrum-web-components.adobe.com/?path=/docs/patterns-ai-toolkit-response-status--docs',
        );
        expect(group.querySelector('[data-widget="see-in-figma"]').href).to.equal(
          'https://www.figma.com/design/3WdX799d7ptEVA6RuTESXs/Spectrum-AI-Toolkit?node-id=1-2&m=dev',
        );
      });
    });

    it('defers widgets below the desktop breakpoint and does not duplicate them on return', async () => {
      window.history.pushState({}, '', '/web/swc/patterns/ai-toolkit/response-status');
      mql.dispatch(false);
      expect(await loadPageNav()).to.be.null;
      expect(fetchStub.called).to.be.false;
      mql.dispatch(true);
      const el = document.querySelector('nav.page-nav');
      expect(el).to.not.be.null;
      await waitForEl(el, '.page-nav-widgets');
      mql.dispatch(false);
      expect(document.querySelector('nav.page-nav')).to.be.null;
      mql.dispatch(true);
      expect(document.querySelector('nav.page-nav')).to.equal(el);
      expect(el.querySelectorAll('.page-nav-widgets')).to.have.lengthOf(1);
      expect(observer.count).to.equal(0);
    });

    it('keeps the pattern Design widget private on CDN', async () => {
      setConfig({ ...SAFE_CONFIG, cdnEnv: true });
      window.history.pushState({}, '', '/web/swc/patterns/ai-toolkit/response-status');
      const el = await loadPageNav();
      expect(el).to.not.be.null;
      const group = await waitForEl(el, '.page-nav-widgets');
      expect(group.querySelector('[data-widget="see-in-figma"]')).to.be.null;
      expect(group.querySelector('[data-widget="go-to-impl"]')).to.not.be.null;
      expect(fetchStub.calledOnceWithExactly(
        `${window.location.origin}/deps/status/response-status.json`,
      )).to.be.true;
    });
  });

  describe('the navigation links at the desktop viewport', () => {
    let el;

    beforeEach(async () => {
      stubMatchMedia(sandbox, true);
      makeDOM();
      el = await loadPageNav();
    });

    it('marks the nav ready once it has headings to list', () => {
      expect(el.dataset.pageNav).to.equal('ready');
    });

    it('appends a list directly to the nav without a details wrapper', () => {
      expect(el.querySelector('details')).to.be.null;
      expect(el.querySelector(':scope > ul')).to.not.be.null;
    });

    it('link text matches the corresponding h2 heading text', () => {
      const texts = [...el.querySelectorAll('ul a')].map((a) => a.textContent);
      expect(texts).to.include('Section One');
      expect(texts).to.include('Section Two');
    });

    it('each link href points to the id of its h2 heading', () => {
      const link = [...el.querySelectorAll('ul a')].find((a) => a.textContent === 'Section One');
      expect(link.getAttribute('href')).to.equal('#section-one');
    });

    it('no links have aria-current set before scrolling', () => {
      expect(el.querySelector('[aria-current]')).to.be.null;
    });
  });

  describe('the nav is removed from the DOM below the desktop breakpoint', () => {
    it('detaches the nav element at a small-screen viewport', async () => {
      stubMatchMedia(sandbox, false);
      makeDOM();
      await loadPageNav();
      expect(document.querySelector('nav.page-nav')).to.be.null;
    });

    it('detaches the nav element when the viewport shrinks below the breakpoint', async () => {
      const mql = stubMatchMedia(sandbox, true);
      makeDOM();
      const el = await loadPageNav();
      expect(el.querySelector('ul')).to.not.be.null;
      mql.dispatch(false);
      expect(el.isConnected).to.be.false;
      expect(document.querySelector('nav.page-nav')).to.be.null;
    });

    it('restores the nav in place when the viewport grows past the breakpoint', async () => {
      const mql = stubMatchMedia(sandbox, false);
      makeDOM();
      expect(await loadPageNav()).to.be.null;
      mql.dispatch(true);
      const el = document.querySelector('nav.page-nav');
      expect(el).to.not.be.null;
      expect(el.querySelectorAll('ul li').length).to.equal(2);
    });

    it('starts and stops scroll spy as the nav crosses the desktop breakpoint', async () => {
      const mql = stubMatchMedia(sandbox, false);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      await loadPageNav();

      expect(io.count).to.equal(0);
      mql.dispatch(true);
      expect(io.count).to.equal(1);
      mql.dispatch(false);
      expect(io.disconnectCount).to.equal(1);
      mql.dispatch(true);
      expect(io.count).to.equal(2);
    });

    it('reuses its nav and widgets across viewport changes', async () => {
      const mql = stubMatchMedia(sandbox, false);
      stubIntersectionObserver(sandbox);
      makeDOM();
      await loadPageNav();

      mql.dispatch(true);
      const firstNav = document.querySelector('nav.page-nav');
      const firstWidgets = await waitForEl(firstNav, '.page-nav-widgets');
      mql.dispatch(false);
      mql.dispatch(true);

      expect(document.querySelector('nav.page-nav')).to.equal(firstNav);
      expect(document.querySelector('.page-nav-widgets')).to.equal(firstWidgets);
      expect(document.querySelectorAll('.page-nav-widgets').length).to.equal(1);
    });

    it('restores initial-hash current state when first shown on desktop', async () => {
      const originalUrl = window.location.pathname + window.location.search + window.location.hash;
      const mql = stubMatchMedia(sandbox, false);
      stubIntersectionObserver(sandbox);
      sandbox.stub(Element.prototype, 'scrollIntoView');
      makeDOM();
      window.history.pushState({}, '', `${window.location.pathname}#section-two`);
      try {
        await loadPageNav();
        mql.dispatch(true);
        expect(document.querySelector('a[href="#section-two"]').getAttribute('aria-current'))
          .to.equal('location');
      } finally {
        window.history.replaceState({}, '', originalUrl);
      }
    });
  });

  describe('scroll spy keeps the active link in sync with the visible heading', () => {
    it('maps a trailing-size heading to its normalized link id', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      const main = document.createElement('main');
      main.innerHTML = `
        <h1>Page</h1>
        <h2 id="heading-5-size-xl">Heading 5</h2>
      `;
      document.body.append(main);

      const el = await loadPageNav();
      const heading = main.querySelector('h2');
      const link = el.querySelector('a[href="#heading-5"]');

      expect(link).to.not.be.null;
      io.trigger([{ target: heading, isIntersecting: true }]);
      expect(link.getAttribute('aria-current')).to.equal('location');
    });

    // Regression: the observer only reports headings whose intersection
    // *changed*. When the page is at the top, both the h1 and the first section
    // sit inside the active band, so clicking the first link scrolls the h1 out
    // and reports ONLY the h1's exit — no entry for the first section, which was
    // already (and stays) intersecting. The callback must still re-select the
    // first section as the topmost visible heading rather than bailing on the
    // exit-only batch and leaving the previous heading active.
    it('activates the first link on the first click when its heading is already in the band', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const h1 = document.querySelector('main h1');
      const headings = [...document.querySelectorAll('main h1, main h2')];
      const firstLink = el.querySelector('ul li:first-child a');

      // At the top of the page the h1 and every section are in the band; the
      // topmost (h1) is active, so no section link is marked yet.
      io.trigger(headings.map((target) => ({ target, isIntersecting: true })));
      expect(firstLink.getAttribute('aria-current')).to.be.null;

      // Clicking the first link scrolls the h1 out of the band. The observer
      // reports only that exit; the first section is now the topmost visible.
      io.trigger([{ target: h1, isIntersecting: false }]);
      expect(firstLink.getAttribute('aria-current')).to.equal('location');
    });

    it('moves aria-current to the next section and clears the previous one', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const [sectionOne, sectionTwo] = [...document.querySelectorAll('main h2')];
      const [firstLink, secondLink] = [...el.querySelectorAll('ul li a')];

      io.trigger([{ target: sectionOne, isIntersecting: true }]);
      expect(firstLink.getAttribute('aria-current')).to.equal('location');

      // Section two scrolls in and section one scrolls out.
      io.trigger([
        { target: sectionTwo, isIntersecting: true },
        { target: sectionOne, isIntersecting: false },
      ]);
      expect(secondLink.getAttribute('aria-current')).to.equal('location');
      expect(firstLink.getAttribute('aria-current')).to.be.null;
    });

    it('observes every h2 plus the h1 back-to-top target', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      await loadPageNav();

      expect(io.count).to.equal(1);
      // The h1 is observed last, after the section headings it backs up to.
      expect(io.targets).to.deep.equal([
        ...document.querySelectorAll('main h2'),
        document.querySelector('main h1'),
      ]);
    });
  });

  describe('clicking a link marks it current immediately', () => {
    // A clicked heading's own scroll can undershoot (see the .is-current
    // describe below), so the link can't wait on the observer to confirm it.
    it('sets aria-current synchronously, before any observer signal', async () => {
      stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const firstLink = el.querySelector('ul li:first-child a');
      firstLink.click();

      expect(firstLink.getAttribute('aria-current')).to.equal('location');
    });

    it('moves aria-current to the newly clicked link and clears the previous one', async () => {
      stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const [firstLink, secondLink] = [...el.querySelectorAll('ul a')];
      firstLink.click();
      secondLink.click();

      expect(secondLink.getAttribute('aria-current')).to.equal('location');
      expect(firstLink.getAttribute('aria-current')).to.be.null;
    });
  });

  describe('the last link gets a visual-only .is-current stand-in when clicked', () => {
    // The last heading can sit too close to the document's end to ever cross
    // into the observer's (bottom -50%) active band on its own, so it doesn't
    // earn aria-current the way the others do — .is-current stands in for it.
    it('adds is-current alongside aria-current when the last section link is clicked', async () => {
      stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const links = [...el.querySelectorAll('ul a')];
      const lastLink = links[links.length - 1];
      lastLink.click();

      expect(lastLink.classList.contains('is-current')).to.be.true;
      expect(lastLink.getAttribute('aria-current')).to.equal('location');
    });

    it('does not add is-current to a non-last link when clicked', async () => {
      stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const firstLink = el.querySelector('ul li:first-child a');
      firstLink.click();

      expect(firstLink.classList.contains('is-current')).to.be.false;
    });

    it('clears is-current from the last link once a different link becomes active', async () => {
      stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const links = [...el.querySelectorAll('ul a')];
      const lastLink = links[links.length - 1];
      lastLink.click();
      expect(lastLink.classList.contains('is-current')).to.be.true;

      links[0].click();
      expect(lastLink.classList.contains('is-current')).to.be.false;
      expect(lastLink.getAttribute('aria-current')).to.be.null;
    });
  });

  describe('a click suppresses the scroll spy until the visitor scrolls themselves', () => {
    // Regression: clicking a link that undershoots can leave an earlier heading
    // sitting in the observer's band. The observer's own async reaction to that
    // click-triggered scroll used to fire right after and steal the highlight
    // back — this is what the suppression exists to prevent.
    it('ignores an observer signal for a different heading right after a click', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const [sectionOne] = document.querySelectorAll('main h2');
      const [firstLink, secondLink] = [...el.querySelectorAll('ul a')];

      secondLink.click();
      io.trigger([{ target: sectionOne, isIntersecting: true }]);

      expect(secondLink.getAttribute('aria-current')).to.equal('location');
      expect(firstLink.getAttribute('aria-current')).to.be.null;
    });

    it('resumes once the visitor scrolls (a wheel event) themselves', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();

      const [sectionOne] = document.querySelectorAll('main h2');
      const [firstLink, secondLink] = [...el.querySelectorAll('ul a')];

      secondLink.click();
      window.dispatchEvent(new Event('wheel'));
      io.trigger([{ target: sectionOne, isIntersecting: true }]);

      expect(firstLink.getAttribute('aria-current')).to.equal('location');
      expect(secondLink.getAttribute('aria-current')).to.be.null;
    });

    it('does not resume for non-scroll keys or scroll keys from editable controls', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      const input = document.createElement('input');
      document.body.append(input);
      const el = await loadPageNav();
      const [sectionOne] = document.querySelectorAll('main h2');
      const [firstLink, secondLink] = [...el.querySelectorAll('ul a')];

      secondLink.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
      io.trigger([{ target: sectionOne, isIntersecting: true }]);

      expect(secondLink.getAttribute('aria-current')).to.equal('location');
      expect(firstLink.getAttribute('aria-current')).to.be.null;
    });

    it('resumes for a scroll key outside editable controls', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();
      const [sectionOne] = document.querySelectorAll('main h2');
      const [firstLink] = [...el.querySelectorAll('ul a')];

      el.querySelector('a[href="#section-two"]').click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown' }));
      io.trigger([{ target: sectionOne, isIntersecting: true }]);

      expect(firstLink.getAttribute('aria-current')).to.equal('location');
    });

    it('clears stale active state when popstate has no matching heading', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      makeDOM();
      const el = await loadPageNav();
      const [sectionOne] = document.querySelectorAll('main h2');
      const [firstLink, secondLink] = [...el.querySelectorAll('ul a')];

      secondLink.click();
      window.history.pushState({}, '', window.location.pathname);
      window.dispatchEvent(new PopStateEvent('popstate'));
      expect(el.querySelector('[aria-current]')).to.be.null;

      io.trigger([{ target: sectionOne, isIntersecting: true }]);
      expect(firstLink.getAttribute('aria-current')).to.equal('location');
    });
  });

  describe('revealing navigation targets before scrolling', () => {
    let originalUrl;

    beforeEach(() => {
      originalUrl = window.location.href;
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
    });

    afterEach(() => {
      window.history.replaceState(null, '', originalUrl);
    });

    it('keeps tab-prefixed links stable through collisions and section cleanup', async () => {
      document.body.innerHTML = `<aside id="spectrum-android-heading">Navigation</aside><main>
        <div><h1>Platforms</h1></div>
        <div><div class="tabs"><div><div><ul>
          <li>Spectrum iOS</li><li>Spectrum Android</li>
        </ul></div></div></div></div>
        <div><h2 id="heading">Heading</h2></div>
        <div> </div>
        <div><h2 id="heading-1">Heading</h2><h3 id="details">Details</h3></div>
      </main>`;
      const main = document.querySelector('main');
      const nav = await loadPageNav();
      const ids = [...main.querySelectorAll('h2, h3')].map((heading) => heading.id);
      expect(ids).to.deep.equal([
        'spectrum-ios-heading', 'spectrum-android-heading-2', 'spectrum-android-details',
      ]);
      expect([...nav.querySelectorAll('ul a')].map((link) => link.hash)).to.deep.equal([
        '#spectrum-ios-heading', '#spectrum-android-heading-2',
      ]);

      setConfig({ ...SAFE_CONFIG, linkBlocks: [] });
      await loadArea({ area: main });

      expect([...main.querySelectorAll('h2, h3')].map((heading) => heading.id)).to.deep.equal(ids);
      expect(document.querySelectorAll('[id="spectrum-android-heading"]')).to.have.length(1);
      nav.querySelector('a[href="#spectrum-android-heading-2"]').click();
      const heading = document.getElementById('spectrum-android-heading-2');
      await waitFor(() => document.activeElement === heading);
      expect(heading.checkVisibility()).to.be.true;
      expect(main.querySelector('swc-tabs').selected).to.equal('tab-2');
    });

    for (const { label, text, id } of [
      { label: 'Size L', text: 'Heading', id: 'size-l-heading' },
      { label: 'Spectrum iOS', text: 'Size L', id: 'spectrum-ios-size-l' },
    ]) {
      for (const navFirst of [true, false]) {
        it(`preserves ${id} with ${navFirst ? 'page-nav' : 'tabs'} first`, async () => {
          document.body.innerHTML = `<main>
            <div><h1>Platforms</h1></div>
            <div><div class="tabs"><div><div><ul><li>${label}</li></ul></div></div></div></div>
            <div><h2 id="heading">${text}</h2></div>
          </main>`;
          const main = document.querySelector('main');
          setConfig({ ...SAFE_CONFIG, linkBlocks: [] });
          let nav;
          if (navFirst) { nav = await loadPageNav(); }
          await loadArea({ area: main });
          if (!navFirst) { nav = await loadPageNav(); }

          expect(main.querySelector('h2').id).to.equal(id);
          expect(nav.querySelector('ul a').hash).to.equal(`#${id}`);
        });
      }
    }

    it('lets a target container finish revealing a clicked heading before scroll and focus', async () => {
      makeDOM();
      const el = await loadPageNav();
      const heading = document.querySelectorAll('main h2')[1];
      const scroll = sandbox.stub(heading, 'scrollIntoView');
      const focus = sandbox.spy(heading, 'focus');
      let reveal;
      const update = new Promise((resolve) => { reveal = resolve; });
      const onReveal = sandbox.spy((event) => event.detail.waitUntil(update));
      heading.parentElement.addEventListener('page-nav:reveal-target', onReveal);

      el.querySelector('a[href="#section-two"]').click();

      expect(onReveal.calledOnce).to.be.true;
      expect(onReveal.firstCall.args[0].target === heading).to.be.true;
      expect(scroll.called).to.be.false;
      expect(focus.called).to.be.false;
      reveal();
      await waitFor(() => scroll.called);
      expect(scroll.calledOnceWithExactly({ block: 'start', behavior: 'instant' })).to.be.true;
      expect(focus.calledOnceWithExactly({ preventScroll: true })).to.be.true;
    });

    it('reveals an initial hash target before scrolling', async () => {
      makeDOM();
      const heading = document.querySelectorAll('main h2')[1];
      const scroll = sandbox.stub(heading, 'scrollIntoView');
      let reveal;
      const update = new Promise((resolve) => { reveal = resolve; });
      heading.addEventListener('page-nav:reveal-target', (event) => event.detail.waitUntil(update));
      window.history.replaceState(null, '', '#section-two');

      await loadPageNav();

      expect(scroll.called).to.be.false;
      reveal();
      await waitFor(() => scroll.called);
      expect(scroll.calledOnce).to.be.true;
    });

    it('does not finish stale navigation after another heading is selected', async () => {
      makeDOM();
      const el = await loadPageNav();
      const [first, second] = document.querySelectorAll('main h2');
      const firstScroll = sandbox.stub(first, 'scrollIntoView');
      const secondScroll = sandbox.stub(second, 'scrollIntoView');
      let reveal;
      const update = new Promise((resolve) => { reveal = resolve; });
      first.addEventListener('page-nav:reveal-target', (event) => event.detail.waitUntil(update));

      el.querySelector('a[href="#section-one"]').click();
      el.querySelector('a[href="#section-two"]').click();
      expect(secondScroll.calledOnce).to.be.true;
      reveal();
      await update;
      await Promise.resolve();

      expect(firstScroll.called).to.be.false;
    });
  });

  describe('resolving a #hash present at import time (a direct deep link)', () => {
    let originalUrl;

    beforeEach(() => {
      originalUrl = window.location.pathname + window.location.search + window.location.hash;
    });

    afterEach(() => {
      window.history.pushState({}, '', originalUrl);
      window.localStorage.removeItem('lazyhash');
    });

    it('scrolls to the resolved heading itself and marks its link current', async () => {
      stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
      const scrollIntoView = sandbox.stub(Element.prototype, 'scrollIntoView');
      makeDOM();
      window.history.pushState({}, '', `${window.location.pathname}#section-two`);

      const el = await loadPageNav();
      const link = [...el.querySelectorAll('ul a')].find((a) => a.textContent === 'Section Two');

      expect(scrollIntoView.calledOnceWithExactly({
        block: 'start',
        behavior: 'instant',
      })).to.be.true;
      expect(window.localStorage.getItem('lazyhash')).to.be.null;
      expect(link.getAttribute('aria-current')).to.equal('location');
    });

    it('suppresses the scroll spy so a later observer signal cannot override the initial target', async () => {
      stubMatchMedia(sandbox, true);
      const io = stubIntersectionObserver(sandbox);
      sandbox.stub(Element.prototype, 'scrollIntoView');
      makeDOM();
      window.history.pushState({}, '', `${window.location.pathname}#section-two`);

      const el = await loadPageNav();
      const [sectionOne] = document.querySelectorAll('main h2');
      const [firstLink, secondLink] = [...el.querySelectorAll('ul a')];

      io.trigger([{ target: sectionOne, isIntersecting: true }]);

      expect(secondLink.getAttribute('aria-current')).to.equal('location');
      expect(firstLink.getAttribute('aria-current')).to.be.null;
    });

    // Regression: an unrelated element elsewhere in the document (e.g. the
    // sitenav, which slugifies its own category names into ids the same way)
    // can happen to share an id with what a heading would slugify to. A plain
    // document.getElementById(hash) would resolve to whichever comes first in
    // the document — this must resolve against the collected headings instead.
    it('does not scroll to or activate an element that shares the hash id but is not a collected heading', async () => {
      stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
      const scrollIntoView = sandbox.stub(Element.prototype, 'scrollIntoView');

      const decoy = document.createElement('div');
      decoy.id = 'section-two';
      document.body.append(decoy);

      makeDOM({ h2Texts: ['Section One'] });
      window.history.pushState({}, '', `${window.location.pathname}#section-two`);

      await loadPageNav();

      expect(scrollIntoView.called).to.be.false;
      expect(document.querySelector('[aria-current]')).to.be.null;
    });
  });

  describe('when h1 is absent', () => {
    it('does not include a back-to-top link', async () => {
      stubMatchMedia(sandbox, true);
      makeDOM({ h1Text: null });
      const el = await loadPageNav();
      const links = [...el.querySelectorAll('ul a')];
      expect(links.every((a) => a.textContent !== 'Back to top')).to.be.true;
    });
  });

  describe('ids and accessibility attributes are assigned regardless of viewport', () => {
    beforeEach(() => {
      stubMatchMedia(sandbox, false);
    });

    it('assigns a slugified id to an h2 that has none', async () => {
      makeDOM({ h2Texts: ['Getting Started'] });
      await loadPageNav();
      expect(document.querySelector('main h2').id).to.equal('getting-started');
    });

    it('assigns a slugified id to the h1', async () => {
      makeDOM();
      await loadPageNav();
      expect(document.querySelector('main h1').id).to.equal('page-title');
    });

    it('preserves an existing id on an h2', async () => {
      const main = document.createElement('main');
      const h1 = document.createElement('h1');
      h1.textContent = 'Page';
      const h2 = document.createElement('h2');
      h2.id = 'my-custom-id';
      h2.textContent = 'Custom';
      main.append(h1, h2);
      document.body.append(main);
      await loadPageNav();
      expect(document.querySelector('main h2').id).to.equal('my-custom-id');
    });

    it('strips a single-letter size modifier prefix from an existing id', async () => {
      const main = document.createElement('main');
      const h1 = document.createElement('h1');
      h1.textContent = 'Page';
      const h2 = document.createElement('h2');
      h2.id = 'size-m-anatomy';
      h2.textContent = 'Anatomy';
      main.append(h1, h2);
      document.body.append(main);
      await loadPageNav();
      expect(document.querySelector('main h2').id).to.equal('anatomy');
    });

    it('strips a multi-character size modifier prefix from an existing id', async () => {
      const main = document.createElement('main');
      const h1 = document.createElement('h1');
      h1.textContent = 'Page';
      const h2 = document.createElement('h2');
      h2.id = 'size-xl-component-options';
      h2.textContent = 'Component options';
      main.append(h1, h2);
      document.body.append(main);
      await loadPageNav();
      expect(document.querySelector('main h2').id).to.equal('component-options');
    });

    it('strips only the leading size modifier from a hyphenated id', async () => {
      const main = document.createElement('main');
      const h1 = document.createElement('h1');
      h1.textContent = 'Page';
      const h2 = document.createElement('h2');
      h2.id = 'size-2xl-multi-word-heading';
      h2.textContent = 'Multi word heading';
      main.append(h1, h2);
      document.body.append(main);
      await loadPageNav();
      expect(document.querySelector('main h2').id).to.equal('multi-word-heading');
    });

    it('strips a trailing size modifier from an existing id', async () => {
      const main = document.createElement('main');
      const h1 = document.createElement('h1');
      h1.textContent = 'Page';
      const h2 = document.createElement('h2');
      h2.id = 'heading-5-size-xl';
      h2.textContent = 'Heading 5';
      main.append(h1, h2);
      document.body.append(main);
      await loadPageNav();
      expect(document.querySelector('main h2').id).to.equal('heading-5');
    });

    it('does not touch an id that merely starts with "size" but has no modifier prefix', async () => {
      const main = document.createElement('main');
      const h1 = document.createElement('h1');
      h1.textContent = 'Page';
      const h2 = document.createElement('h2');
      h2.id = 'sizeable-content';
      h2.textContent = 'Sizeable content';
      main.append(h1, h2);
      document.body.append(main);
      await loadPageNav();
      expect(document.querySelector('main h2').id).to.equal('sizeable-content');
    });

    it('deduplicates ids by appending a numeric suffix when two h2s share text', async () => {
      makeDOM({ h2Texts: ['Overview', 'Overview'] });
      await loadPageNav();
      const [first, second] = document.querySelectorAll('main h2');
      expect(first.id).to.equal('overview');
      expect(second.id).to.equal('overview-2');
    });

    it('deduplicates authored ids in DOM order', async () => {
      makeDOM();
      const [first, second] = document.querySelectorAll('main h2');
      first.id = 'overview';
      second.id = 'overview';
      await loadPageNav();
      expect(first.id).to.equal('overview');
      expect(second.id).to.equal('overview-2');
    });

    it('deduplicates an authored id that belongs to a non-heading element', async () => {
      const reserved = document.createElement('div');
      reserved.id = 'overview';
      document.body.prepend(reserved);
      makeDOM({ h2Texts: ['Overview'] });
      document.querySelector('main h2').id = 'overview';
      await loadPageNav();
      expect(document.querySelector('main h2').id).to.equal('overview-2');
    });

    it('sets tabindex="-1" on each h2 heading', async () => {
      makeDOM();
      await loadPageNav();
      document.querySelectorAll('main h2').forEach((h) => {
        expect(h.getAttribute('tabindex')).to.equal('-1');
      });
    });

    it('adds page-nav-target class to each h2 heading', async () => {
      makeDOM();
      await loadPageNav();
      document.querySelectorAll('main h2').forEach((h) => {
        expect(h.classList.contains('page-nav-target')).to.be.true;
      });
    });

    it('sets tabindex="-1" on the h1', async () => {
      makeDOM();
      await loadPageNav();
      expect(document.querySelector('main h1').getAttribute('tabindex')).to.equal('-1');
    });

    it('adds page-nav-target class to the h1', async () => {
      makeDOM();
      await loadPageNav();
      expect(document.querySelector('main h1').classList.contains('page-nav-target')).to.be.true;
    });
  });

  describe('isComponentPath — widget URL gate', () => {
    it('is true when "components" is a path segment', () => {
      expect(isComponentPath('/web/swc/components/button')).to.be.true;
    });

    it('is false for a non-component interior page', () => {
      expect(isComponentPath('/web/swc/get-started')).to.be.false;
    });

    it('is false for the home page', () => {
      expect(isComponentPath('/')).to.be.false;
    });

    it('does not match a partial segment such as "componentsx"', () => {
      expect(isComponentPath('/web/swc/componentsx/button')).to.be.false;
    });
  });

  describe('shouldRenderWidget — which widgets survive the URL filter', () => {
    const copyMarkdown = { name: 'copy-markdown' };
    const goToImpl = { name: 'go-to-impl' };
    const seeInFigma = { name: 'see-in-figma', private: true };

    it('renders a global widget (copy-markdown) on a non-component page', () => {
      expect(shouldRenderWidget(copyMarkdown, false)).to.be.true;
    });

    it('renders a global widget on a component page too', () => {
      expect(shouldRenderWidget(copyMarkdown, true)).to.be.true;
    });

    it('hides a non-global widget on a non-component page', () => {
      expect(shouldRenderWidget(goToImpl, false)).to.be.false;
    });

    it('renders a non-global widget on a component page', () => {
      expect(shouldRenderWidget(goToImpl, true)).to.be.true;
    });

    it('offers a private widget for audience gating on a component page', () => {
      expect(shouldRenderWidget(seeInFigma, true)).to.be.true;
    });

    it('offers implementation and private Design widgets on pattern pages', () => {
      expect(shouldRenderWidget(goToImpl, false, true)).to.be.true;
      expect(shouldRenderWidget(seeInFigma, false, true)).to.be.true;
    });

    it('still requires the URL gate for a private widget', () => {
      expect(shouldRenderWidget(seeInFigma, false)).to.be.false;
    });
  });

  describe('authored status actions', () => {
    let originalUrl;
    let fetchStub;
    let mql;

    beforeEach(() => {
      originalUrl = window.location.pathname + window.location.search + window.location.hash;
      mql = stubMatchMedia(sandbox, true);
      stubIntersectionObserver(sandbox);
      setConfig({ ...SAFE_CONFIG, cdnEnv: false });
      fetchStub = sandbox.stub(window, 'fetch').resolves({
        ok: true, json: async () => ({ web: {} }),
      });
      resetComponentSliceCacheForTests();
      window.history.pushState({}, '', '/web/swc/components/action-button');
      makeDOM();
    });

    afterEach(() => {
      window.history.pushState({}, '', originalUrl);
    });

    [false, true].forEach((statusFirst) => {
      it(`uses authored links instead of automatic actions when ${statusFirst ? 'pills' : 'navigation'} initialize first`, async () => {
        const source = mountAuthoredStatus();
        if (statusFirst) { await initStatus(source); }
        const nav = await loadPageNav();
        const group = await waitForEl(nav, '.page-nav-widgets');
        if (!statusFirst) { await initStatus(source); }

        const links = [...group.querySelectorAll('a')];
        expect(links.map((link) => link.textContent.trim()))
          .to.deep.equal(['iOS GitHub repo: Menu', 'iOS Figma: Menu']);
        expect(links.map((link) => link.getAttribute('href'))).to.deep.equal([
          `${window.location.origin}/authored-code`, 'https://www.figma.com/design/authored',
        ]);
        expect(links.every((link) => link.dataset.widget === 'authored')).to.be.true;
        expect(links.every((link) => !link.querySelector('svg'))).to.be.true;
        expect(links.every((link) => !link.hasAttribute('target')
          && !link.hasAttribute('aria-label'))).to.be.true;
        expect(group.querySelectorAll('[data-widget="copy-markdown"]')).to.have.lengthOf(1);
        expect(source.querySelectorAll('.component-status-pill')).to.have.lengthOf(3);
        expect(fetchStub.called).to.be.false;
      });
    });

    it('reuses authored link content and attributes without generating an icon', async () => {
      const source = mountAuthoredStatus(`
        <div><div><a href="/resource" target="_blank" rel="noopener" aria-label="Custom resource"><span class="icon" aria-hidden="true"><svg><path d="M0 0h10v10z"></path></svg></span><strong>Explore this resource</strong></a></div></div>
      `);
      const authoredLink = source.querySelector('a');
      const nav = await loadPageNav();
      const group = await waitForEl(nav, '.page-nav-widgets');
      const action = group.querySelector('a');

      expect(action.dataset.widget).to.equal('authored');
      expect(action.innerHTML).to.equal(authoredLink.innerHTML);
      expect(action.getAttribute('aria-label')).to.equal('Custom resource');
      expect(action.target).to.equal('_blank');
      expect(action.rel).to.equal('noopener');
      expect(action.querySelectorAll('svg')).to.have.lengthOf(1);
    });

    it('retains authored actions when a decorated fragment moves into the page', async () => {
      const log = sandbox.spy();
      setConfig({
        ...SAFE_CONFIG, cdnEnv: false, linkBlocks: [], log,
      });
      fetchStub.withArgs('/fragments/status').resolves(new Response(`
        <main><div><div class="component-status">
          <div><div><a href="/legacy">Code deprecated</a></div></div>
        </div></div></main>
      `));
      const { loadFragment } = await import('../../blocks/fragment/fragment.js');
      const { fragment } = await loadFragment('/fragments/status');
      document.querySelector('main').append(fragment);

      const nav = await loadPageNav();
      const group = await waitForEl(nav, '.page-nav-widgets');

      expect(group.querySelector('[data-widget="authored"]')?.getAttribute('href'))
        .to.equal(`${window.location.origin}/legacy`);
      expect(fragment.querySelector('.component-status-pill')?.textContent)
        .to.equal('Code deprecated');
      expect(log.called).to.be.false;
      expect(fetchStub.calledOnceWithExactly('/fragments/status')).to.be.true;
    });

    ['copy-markdown', 'go-to-impl'].forEach((focusedWidget) => {
      it(`replaces automatic actions with a late fragment while preserving ${focusedWidget} focus`, async () => {
        const log = sandbox.spy();
        setConfig({
          ...SAFE_CONFIG, cdnEnv: false, linkBlocks: [], log,
        });
        const nav = await loadPageNav();
        const group = await waitForEl(nav, '.page-nav-widgets');
        const contents = nav.querySelector(':scope > ul');
        const copy = group.querySelector('[data-widget="copy-markdown"]');
        group.querySelector(`[data-widget="${focusedWidget}"]`).focus();
        fetchStub.resetHistory();
        fetchStub.withArgs('/fragments/late-status').resolves(new Response(`
          <main><div><div class="component-status">
            <div><div><a href="/legacy">Code deprecated</a></div></div>
          </div></div></main>
        `));
        const { loadFragment } = await import('../../blocks/fragment/fragment.js');
        const { fragment } = await loadFragment('/fragments/late-status');
        expect(group.querySelector('[data-widget="go-to-impl"]').textContent.trim())
          .to.equal('Go to SWC');

        document.querySelector('main').append(fragment);
        await waitFor(() => group.querySelector('a')?.textContent.trim() === 'Code deprecated');

        expect(nav.querySelectorAll('.page-nav-widgets')).to.have.lengthOf(1);
        expect(nav.querySelector('.page-nav-widgets')).to.equal(group);
        expect(nav.querySelector(':scope > ul')).to.equal(contents);
        expect(group.querySelector('[data-widget="copy-markdown"]')).to.equal(copy);
        expect(group.querySelectorAll('a')).to.have.lengthOf(1);
        expect(group.querySelector('a').href).to.equal(`${window.location.origin}/legacy`);
        expect(document.activeElement).to.equal(
          focusedWidget === 'copy-markdown' ? copy : group.querySelector('a'),
        );
        expect(log.called).to.be.false;
        expect(fetchStub.calledOnceWithExactly('/fragments/late-status')).to.be.true;
      });
    });

    [
      ['informational', '<div><div>Code not available</div></div>'],
      ['invalid', '<div></div>'],
      ['empty', '<div><div></div></div>'],
    ].forEach(([description, rows]) => {
      it(`removes automatic actions for a late ${description} source without restoring fallback`, async () => {
        const log = sandbox.spy();
        setConfig({ ...SAFE_CONFIG, cdnEnv: true, log });
        const nav = await loadPageNav();
        const group = await waitForEl(nav, '.page-nav-widgets');
        const copy = group.querySelector('[data-widget="copy-markdown"]');
        group.querySelector('[data-widget="go-to-impl"]').focus();
        fetchStub.resetHistory();
        const source = mountAuthoredStatus(rows);

        await initStatus(source);
        await decorateAudience(document);
        await waitFor(() => group.querySelectorAll('a').length === 0);

        expect(group.querySelector('[data-widget="copy-markdown"]')).to.equal(copy);
        expect(document.activeElement).to.equal(copy);
        expect(fetchStub.called).to.be.false;
        expect(log.callCount).to.equal(description === 'invalid' ? 1 : 0);
      });
    });

    [
      ['invalid', '<div></div>'],
      ['empty', '<div><div></div></div>'],
    ].forEach(([description, rows]) => {
      [false, true].forEach((navFirst) => {
        it(`suppresses automatic actions for a fragment's ${description} component-status when navigation loads ${navFirst ? 'first' : 'last'}`, async () => {
          const log = sandbox.spy();
          setConfig({
            ...SAFE_CONFIG, cdnEnv: true, linkBlocks: [], log,
          });
          let nav;
          let group;
          let copy;
          if (navFirst) {
            nav = await loadPageNav();
            group = await waitForEl(nav, '.page-nav-widgets');
            copy = group.querySelector('[data-widget="copy-markdown"]');
            expect(group.querySelector('[data-widget="go-to-impl"]')).not.to.be.null;
            copy.focus();
          }
          fetchStub.resetHistory();
          fetchStub.withArgs('/fragments/empty-status').resolves(new Response(`
            <main><div><div class="component-status">${rows}</div></div></main>
          `));
          const { loadFragment } = await import('../../blocks/fragment/fragment.js');
          const { fragment } = await loadFragment('/fragments/empty-status');
          document.querySelector('main').append(fragment);
          if (!navFirst) {
            nav = await loadPageNav();
            group = await waitForEl(nav, '.page-nav-widgets');
          }

          await waitFor(() => group.querySelectorAll('a').length === 0);

          expect(group.querySelectorAll('[data-widget]')).to.have.lengthOf(1);
          expect(group.querySelector('[data-widget="copy-markdown"]')).not.to.be.null;
          if (navFirst) {
            expect(group.querySelector('[data-widget="copy-markdown"]')).to.equal(copy);
            expect(document.activeElement).to.equal(copy);
          }
          expect(log.callCount).to.equal(description === 'invalid' ? 1 : 0);
          expect(fetchStub.calledOnceWithExactly('/fragments/empty-status')).to.be.true;
        });
      });
    });

    it('does not append stale automatic actions after a late authored render finishes first', async () => {
      let respond;
      fetchStub.returns(new Promise((resolve) => { respond = resolve; }));
      const nav = await loadPageNav();
      await waitFor(() => fetchStub.called);
      const source = mountAuthoredStatus(`
        <div><div><a href="/legacy">Code deprecated</a></div></div>
      `);
      await initStatus(source);
      await waitFor(() => nav.querySelector('a[href$="/legacy"]'));

      respond({ ok: true, json: async () => ({ web: {} }) });
      await settle();

      expect(nav.querySelectorAll('.page-nav-widgets')).to.have.lengthOf(1);
      expect([...nav.querySelectorAll('.page-nav-widgets a')].map((link) => link.href))
        .to.deep.equal([`${window.location.origin}/legacy`]);
      expect(nav.querySelectorAll('[data-widget="copy-markdown"]')).to.have.lengthOf(1);
    });

    it('combines newly inserted sources in document order without duplicate actions', async () => {
      const last = mountAuthoredStatus(`
        <div><div><a href="/last">Code available</a></div></div>
      `);
      await initStatus(last);
      const nav = await loadPageNav();
      const group = await waitForEl(nav, '.page-nav-widgets');
      const first = mountAuthoredStatus(`
        <div><div><a href="/first">Code deprecated</a></div></div>
        <div><div><a href="/last">Code available</a></div></div>
      `);
      last.before(first);

      await initStatus(first);
      await waitFor(() => group.querySelectorAll('a').length === 2);

      expect([...group.querySelectorAll('a')].map((link) => link.href)).to.deep.equal([
        `${window.location.origin}/first`, `${window.location.origin}/last`,
      ]);
      const firstLink = group.querySelector('a');
      const unrelated = document.createElement('p');
      unrelated.textContent = 'Unrelated content';
      document.querySelector('main').append(unrelated);
      await settle();
      expect(group.querySelector('a')).to.equal(firstLink);
      expect(fetchStub.called).to.be.false;
    });

    [
      [false, false], [false, true], [true, false], [true, true],
    ].forEach(([cdnEnv, inherited]) => {
      [false, true].forEach((statusFirst) => {
        it(`filters ${inherited ? 'inherited' : 'direct'} source audiences before deduplicating ${cdnEnv ? 'anonymous CDN' : 'local'} actions when ${statusFirst ? 'pills' : 'navigation'} initialize first`, async () => {
          setConfig({ ...SAFE_CONFIG, cdnEnv });
          const hidden = mountAuthoredStatus(`
            <div><div><a href="/shared-code">Code available</a></div></div>
            <div><div><a href="/hidden-code">Code deprecated</a></div></div>
          `);
          const hiddenContainer = inherited ? document.createElement('div') : hidden;
          if (inherited) {
            hidden.replaceWith(hiddenContainer);
            hiddenContainer.append(hidden);
          }
          hiddenContainer.classList.add(cdnEnv ? 'audience-private' : 'audience-public');
          const visible = mountAuthoredStatus(`
            <div><div><a href="/shared-code">Code available</a></div></div>
            <div><div><a href="/visible-code">Code experimental</a></div></div>
          `);
          const wrapper = document.createElement('div');
          wrapper.className = cdnEnv ? 'audience-public' : 'audience-private';
          visible.replaceWith(wrapper);
          wrapper.append(visible);
          if (statusFirst) {
            await decorateAudience(document);
            await initStatus(visible);
          }

          const nav = await loadPageNav();
          const group = await waitForEl(nav, '.page-nav-widgets');
          if (!statusFirst) {
            expect(hidden.isConnected).to.be.true;
            await decorateAudience(document);
            await initStatus(visible);
          }

          expect(hidden.isConnected).to.be.false;
          expect([...group.querySelectorAll('a')].map((link) => link.getAttribute('href')))
            .to.deep.equal([
              `${window.location.origin}/shared-code`, `${window.location.origin}/visible-code`,
            ]);
          expect(group.querySelectorAll('[data-widget="copy-markdown"]')).to.have.lengthOf(1);
          expect(fetchStub.called).to.be.false;
        });
      });
    });

    ['/patterns/conversational-ai/manual', '/guidance/manual'].forEach((pathname) => {
      it(`renders authored actions without headings on ${pathname}`, async () => {
        document.querySelectorAll('main h2').forEach((heading) => heading.remove());
        window.history.pushState({}, '', pathname);
        mountAuthoredStatus();

        const nav = await loadPageNav();

        expect(nav).to.not.be.null;
        const group = await waitForEl(nav, '.page-nav-widgets');
        expect(nav.getAttribute('aria-label')).to.equal('Page actions');
        expect(group.querySelectorAll('a')).to.have.lengthOf(2);
        expect(fetchStub.called).to.be.false;
      });
    });

    it('keeps unlinked pills informational without restoring automatic actions', async () => {
      const source = mountAuthoredStatus(`
        <div><div>iOS code not available</div></div>
      `);
      await initStatus(source);

      const nav = await loadPageNav();
      const group = await waitForEl(nav, '.page-nav-widgets');

      expect(source.querySelector('.component-status-pill').querySelector('a')).to.be.null;
      expect(group.querySelectorAll('a')).to.have.lengthOf(0);
      expect(group.querySelectorAll('[data-widget]')).to.have.lengthOf(1);
      expect(fetchStub.called).to.be.false;
    });

    it('omits unsafe links and retains authored component-status precedence after manual removal', async () => {
      const log = sandbox.spy();
      setConfig({ ...SAFE_CONFIG, cdnEnv: false, log });
      const source = mountAuthoredStatus(`
        <div><div><a href="javascript:alert(1)">Code available</a></div></div>
      `);
      await initStatus(source);
      source.remove();

      const nav = await loadPageNav();
      const group = await waitForEl(nav, '.page-nav-widgets');

      expect(source.isConnected).to.be.false;
      expect(log.calledOnce).to.be.true;
      expect(group.querySelectorAll('a')).to.have.lengthOf(0);
      expect(fetchStub.called).to.be.false;
    });

    it('does not infer Design restrictions for authored actions on CDN pages', async () => {
      setConfig({ ...SAFE_CONFIG, cdnEnv: true });
      const source = mountAuthoredStatus();
      const nav = await loadPageNav();
      const group = await waitForEl(nav, '.page-nav-widgets');
      await initStatus(source);

      expect([...group.querySelectorAll('a')].map((link) => link.textContent.trim()))
        .to.deep.equal(['iOS GitHub repo: Menu', 'iOS Figma: Menu']);
      expect(source.querySelectorAll('[data-kind="authored"]')).to.have.lengthOf(3);
      expect(fetchStub.called).to.be.false;
    });

    it('does not restore automatic actions after explicit audience filtering removes the authored block', async () => {
      setConfig({ ...SAFE_CONFIG, cdnEnv: true });
      const source = mountAuthoredStatus(`
        <div><div><a href="/private-design">iOS design available</a></div></div>
      `);
      source.classList.add('audience-private');
      await initStatus(source);
      await decorateAudience(document);
      expect(source.isConnected).to.be.false;

      const nav = await loadPageNav();
      const group = await waitForEl(nav, '.page-nav-widgets');

      expect(group.querySelectorAll('a')).to.have.lengthOf(0);
      expect(fetchStub.called).to.be.false;
    });

    it('combines multiple authored blocks in document order without repeating identical actions', async () => {
      const first = mountAuthoredStatus(`
        <div><div><a href="/ios">iOS code available</a></div></div>
      `);
      const second = mountAuthoredStatus(`
        <div><div><a href="/ios">iOS code available</a></div></div>
        <div><div><a href="/android">Android code available</a></div></div>
      `);
      await initStatus(second);
      await initStatus(first);

      const nav = await loadPageNav();
      const group = await waitForEl(nav, '.page-nav-widgets');

      expect([...group.querySelectorAll('a')].map((link) => link.textContent.trim()))
        .to.deep.equal(['iOS code available', 'Android code available']);
      expect(fetchStub.called).to.be.false;
    });

    it('defers authored actions below desktop and does not duplicate them on breakpoint changes', async () => {
      mountAuthoredStatus();
      mql.dispatch(false);
      expect(await loadPageNav()).to.be.null;
      expect(fetchStub.called).to.be.false;

      mql.dispatch(true);
      const nav = document.querySelector('nav.page-nav');
      const group = await waitForEl(nav, '.page-nav-widgets');
      mql.dispatch(false);
      mql.dispatch(true);

      expect(nav.querySelectorAll('.page-nav-widgets')).to.have.lengthOf(1);
      expect(group.querySelectorAll('a')).to.have.lengthOf(2);
      expect(fetchStub.called).to.be.false;
    });
  });

  // page-nav builds and decorates its widgets directly (no fragment, no
  // action-button dispatch) — each widget's own decoration is lazily loaded
  // from its code-split block module (copy-md.js / go-to-impl.js / figma.js).
  describe('renderWidgets', () => {
    let originalUrl;
    let fetchStub;

    beforeEach(() => {
      originalUrl = window.location.pathname + window.location.search + window.location.hash;
      stubMatchMedia(sandbox, true);
      fetchStub = sandbox.stub(window, 'fetch').resolves({
        ok: true,
        json: async () => ({
          web: {
            figma: {
              figmaSource: 's2-web', figmaFile: 'xHBWBBIe2eo5vwoCeNrC4Q', figmaPageId: '9230:3620',
            },
          },
        }),
      });
      resetComponentSliceCacheForTests();
      makeDOM();
    });

    afterEach(() => {
      window.history.pushState({}, '', originalUrl);
    });

    it('renders all three decorated widgets off-CDN without authentication', async () => {
      setConfig({ ...SAFE_CONFIG, cdnEnv: false });
      window.history.pushState({}, '', '/web/swc/components/action-button');
      const el = await loadPageNav();
      const group = await waitForEl(el, '.page-nav-widgets');

      // widgets group sits below the heading TOC list
      expect(group.previousElementSibling).to.equal(el.querySelector('ul'));

      const rendered = [...group.querySelectorAll('[data-widget]')].map((w) => w.dataset.widget);
      expect(rendered).to.deep.equal(['copy-markdown', 'go-to-impl', 'see-in-figma']);

      // copy-markdown becomes a button; the two link widgets stay anchors with
      // their URL-derived hrefs.
      expect(group.querySelector('[data-widget="copy-markdown"]').tagName).to.equal('BUTTON');
      expect(group.querySelector('a[data-widget="go-to-impl"]').getAttribute('href')).to.equal(
        'https://spectrum-web-components.adobe.com/?path=/docs/components-action-button--docs',
      );
      expect(group.querySelector('a[data-widget="see-in-figma"]').getAttribute('href')).to.equal(
        'https://www.figma.com/design/xHBWBBIe2eo5vwoCeNrC4Q/S2---Web?node-id=9230-3620&m=dev',
      );
    });

    it('renders only copy-markdown on a non-component interior page', async () => {
      window.history.pushState({}, '', '/web/swc/get-started');
      const el = await loadPageNav();
      const group = await waitForEl(el, '.page-nav-widgets');

      const rendered = [...group.querySelectorAll('[data-widget]')].map((w) => w.dataset.widget);
      expect(rendered).to.deep.equal(['copy-markdown']);
      expect(fetchStub.called).to.be.false;
    });

    [false, true].forEach((cdnEnv) => {
      it(`${cdnEnv ? 'hides' : 'renders'} both native Figma actions on the shared mobile page ${cdnEnv ? 'for anonymous CDN visitors' : 'locally'}`, async () => {
        setConfig({ ...SAFE_CONFIG, cdnEnv });
        fetchStub.resolves({
          ok: true,
          json: async () => ({
            ios: {
              figma: {
                figmaSource: 's2-ios', figmaFile: 'OQExiy8bX0pRqee71eAWX6', figmaPageId: '3956:67276',
              },
            },
            android: {
              figma: {
                figmaSource: 's2-android', figmaFile: 'Yzbd4jgLTo6KhEPZKwv1WA', figmaPageId: '2002:3805',
              },
            },
          }),
        });
        window.history.pushState({}, '', '/mobile/components/buttons');
        const el = await loadPageNav();
        const group = await waitForEl(el, '.page-nav-widgets');
        const links = [...group.querySelectorAll('[data-widget="see-in-figma"]')];
        expect(links.map((link) => link.textContent.trim())).to.deep.equal(
          cdnEnv ? [] : ['See iOS in Figma', 'See Android in Figma'],
        );
        const docs = [...group.querySelectorAll('[data-widget="go-to-impl"]')];
        expect(docs.map((link) => link.textContent.trim()))
          .to.deep.equal(['Go to iOS', 'Go to Android']);
        expect(docs.map((link) => link.href)).to.deep.equal([
          'https://reimagined-adventure-9p6zm5p.pages.github.io/documentation/spectrumcomponents/button',
          'https://crispy-carnival-2qj6mnv.pages.github.io/spectrum_components/com.adobe.spectrum.components.button/-spectrum-button.html',
        ]);
      });
    });

    it('drops a component-only widget that decorates itself away (no Figma entry)', async () => {
      setConfig({ ...SAFE_CONFIG, cdnEnv: false });
      fetchStub.resolves({ ok: true, json: async () => ({ web: {} }) });
      window.history.pushState({}, '', '/web/swc/components/action-button');
      const el = await loadPageNav();
      const group = await waitForEl(el, '.page-nav-widgets');

      const rendered = [...group.querySelectorAll('[data-widget]')].map((w) => w.dataset.widget);
      expect(rendered).to.deep.equal(['copy-markdown', 'go-to-impl']);
    });

    it('hides see-in-figma from an anonymous visitor on CDN', async () => {
      setConfig({ ...SAFE_CONFIG, cdnEnv: true });
      window.history.pushState({}, '', '/web/swc/components/action-button');
      const el = await loadPageNav();
      const group = await waitForEl(el, '.page-nav-widgets');

      const rendered = [...group.querySelectorAll('[data-widget]')].map((w) => w.dataset.widget);
      expect(rendered).to.deep.equal(['copy-markdown', 'go-to-impl']);
      expect(fetchStub.calledOnceWithExactly(
        `${window.location.origin}/deps/status/action-button.json`,
      )).to.be.true;
    });

    it('renders see-in-figma for a visitor with an active session on CDN', async () => {
      setConfig({ ...SAFE_CONFIG, cdnEnv: true });
      setSessionHint();
      window.adobeIMS = {
        getAccessToken: () => ({ token: 'test-token' }),
        getProfile: async () => ({ email: 'developer@example.com' }),
      };
      window.history.pushState({}, '', '/web/swc/components/action-button');

      const el = await loadPageNav();
      await waitFor(() => window.adobeid?.onReady);
      await window.adobeid.onReady();
      const group = await waitForEl(el, '.page-nav-widgets');

      expect(group.querySelector('[data-widget="see-in-figma"]')).to.not.be.null;

      el.remove();
      document.querySelector('main').remove();
      makeDOM({ h2Texts: [] });
      window.history.pushState({}, '', '/patterns/authored');
      const source = mountAuthoredStatus();
      fetchStub.resetHistory();
      await initStatus(source);
      const authoredNav = await loadPageNav();
      const authoredGroup = await waitForEl(authoredNav, '.page-nav-widgets');
      expect([...authoredGroup.querySelectorAll('[data-widget="authored"]')]
        .map((link) => link.textContent.trim())).to.deep.equal(['iOS GitHub repo: Menu', 'iOS Figma: Menu']);
      expect(source.querySelectorAll('[data-kind="authored"]')).to.have.lengthOf(3);
      expect(fetchStub.called).to.be.false;
    });
  });
});
