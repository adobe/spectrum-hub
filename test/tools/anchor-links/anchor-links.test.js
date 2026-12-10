import { expect } from '@esm-bundle/chai';
import { loadArea, setConfig } from '../../../scripts/ak.js';

describe('anchor-links plugin', () => {
  let frame;

  async function loadPlugin(source = '<h2>Overview</h2><h3>Overview</h3>') {
    const headingCount = new DOMParser().parseFromString(source, 'text/html')
      .querySelectorAll('h1, h2, h3, h4, h5, h6').length;
    frame = document.createElement('iframe');
    const sdk = `
      const actions = {
        daFetch: async () => new Response(${JSON.stringify(source)}),
        sendHTML: (html) => { window.sentHTML = html; },
        closeLibrary: () => { window.dispatchEvent(new Event('links-sent')); },
      };
      export default Promise.resolve({
        context: { org: 'adobe', repo: 'spectrum-hub', path: '/demo' },
        actions,
      });
    `;
    const constants = "export const DA_ORIGIN = 'https://admin.da.live';";
    const imports = {
      'https://da.live/nx/utils/sdk.js': `data:text/javascript,${encodeURIComponent(sdk)}`,
      'https://da.live/nx/public/utils/constants.js': `data:text/javascript,${encodeURIComponent(constants)}`,
    };
    frame.srcdoc = `
      <script type="importmap">${JSON.stringify({ imports })}</script>
      <div id="status-message"></div>
      <div id="main-content" hidden><div id="headings-list"></div></div>
      <button id="create-links" disabled>Create</button>
      <script type="module" src="/tools/anchor-links/anchor-links.js"></script>
    `;
    document.body.append(frame);
    await new Promise((resolve, reject) => {
      let timeout;
      const poll = setInterval(() => {
        if (frame.contentDocument.querySelectorAll('input[name="selected-headings"]').length === headingCount) {
          clearInterval(poll);
          clearTimeout(timeout);
          resolve();
        }
      }, 10);
      timeout = setTimeout(() => {
        clearInterval(poll);
        reject(new Error('Anchor links plugin did not load'));
      }, 5000);
    });
  }

  beforeEach(() => loadPlugin());

  afterEach(() => {
    frame.remove();
    document.querySelector('main')?.remove();
  });

  it('creates links when titles match existing headings and each other', async () => {
    const doc = frame.contentDocument;
    doc.querySelectorAll('input[name="selected-headings"]').forEach((input) => input.click());
    const button = doc.getElementById('create-links');
    expect(button.disabled).to.be.false;

    const sent = new Promise((resolve) => {
      frame.contentWindow.addEventListener('links-sent', resolve, { once: true });
    });
    button.click();
    await sent;
    const container = doc.createElement('div');
    container.innerHTML = frame.contentWindow.sentHTML;
    expect([...container.children].map((el) => el.tagName)).to.deep.equal(['H2', 'H3']);
    expect([...container.querySelectorAll('a')].map((link) => link.textContent))
      .to.deep.equal(['Overview', 'Overview']);
    expect([...container.querySelectorAll('a')].map((link) => link.getAttribute('href')))
      .to.deep.equal(['#overview', '#overview']);
  });

  it('generates the same tab-scoped IDs as the runtime for grouped sections and duplicate headings', async () => {
    frame.remove();
    const source = `<main>
      <div><h2 id="outside">Outside</h2></div>
      <div><div class="tabs"><div><div><ul>
        <li>Spectrum iOS</li><li>Spectrum Android</li>
      </ul></div></div></div></div>
      <div><h3>Heading</h3><div class="section-metadata">
        <div><div>tabs</div><div>start</div></div>
      </div></div>
      <div><h3>Heading</h3></div>
      <div><h3>:size-xl: Heading</h3><div class="section-metadata">
        <div><div>tabs</div><div>start, end</div></div>
      </div></div>
      <div><h3 id="after">After</h3></div>
    </main>`;
    await loadPlugin(source);
    const doc = frame.contentDocument;
    const checkboxes = [...doc.querySelectorAll('input[name="selected-headings"]')];
    expect(checkboxes.map((checkbox) => checkbox.value)).to.deep.equal([
      'outside', 'spectrum-ios-heading', 'spectrum-ios-heading-2',
      'spectrum-android-heading', 'after',
    ]);

    const runtime = new DOMParser().parseFromString(source, 'text/html').querySelector('main');
    const tabHeadings = [...runtime.querySelectorAll('h3')].slice(0, 3);
    tabHeadings.forEach((heading, index) => {
      heading.id = index ? `heading-${index}` : 'heading';
    });
    document.body.append(runtime);
    setConfig({ components: [], hostnames: [], linkBlocks: [] });
    await loadArea({ area: runtime });

    checkboxes.forEach((checkbox) => checkbox.click());
    const sent = new Promise((resolve) => {
      frame.contentWindow.addEventListener('links-sent', resolve, { once: true });
    });
    doc.getElementById('create-links').click();
    await sent;
    const markup = doc.createElement('div');
    markup.innerHTML = frame.contentWindow.sentHTML;
    expect([...markup.querySelectorAll('a')].map((link) => link.hash)).to.deep.equal(
      [...runtime.querySelectorAll('h2, h3')].map((heading) => `#${heading.id}`),
    );
  });

  it('preserves every selected heading level when generating tab-prefixed links', async () => {
    frame.remove();
    const levels = [1, 2, 3, 4, 5, 6];
    await loadPlugin(`<main>
      <div><div class="tabs"><div><div><ul><li>Spectrum iOS</li></ul></div></div></div></div>
      <div>${levels.map((level) => `<h${level}>Heading ${level}</h${level}>`).join('')}</div>
    </main>`);
    const doc = frame.contentDocument;
    doc.querySelectorAll('input[name="selected-headings"]').forEach((input) => input.click());
    const sent = new Promise((resolve) => {
      frame.contentWindow.addEventListener('links-sent', resolve, { once: true });
    });
    doc.getElementById('create-links').click();
    await sent;

    const markup = doc.createElement('div');
    markup.innerHTML = frame.contentWindow.sentHTML;
    expect([...markup.children].map((heading) => heading.tagName)).to.deep.equal(
      levels.map((level) => `H${level}`),
    );
    expect([...markup.querySelectorAll('a')].map((link) => link.hash)).to.deep.equal(
      levels.map((level) => `#spectrum-ios-heading-${level}`),
    );
  });
});
