import { expect } from '@esm-bundle/chai';

describe('anchor-links plugin', () => {
  let frame;

  beforeEach(async () => {
    frame = document.createElement('iframe');
    const sdk = `
      const actions = {
        daFetch: async () => new Response('<h2>Overview</h2><h3>Overview</h3>'),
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
        if (frame.contentDocument.querySelectorAll('input[name="selected-headings"]').length === 2) {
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
  });

  afterEach(() => frame.remove());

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
});
