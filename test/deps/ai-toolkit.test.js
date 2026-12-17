import { expect } from '@esm-bundle/chai';

const families = [
  'conversation-thread',
  'conversation-turn',
  'message-feedback',
  'message-sources',
  'pixel-loader',
  'prompt-field',
  'response-status',
  'suggestion-group',
  'suggestion-item',
  'system-message',
  'upload-attachment',
  'user-message',
];
const tags = [...families, 'response-status-step'].map((name) => `swc-${name}`);
const swcOutput = '/deps/swc/components/dist/index.js';

describe('vendored AI Toolkit', () => {
  let frame;
  let errors;

  beforeEach(async () => {
    frame = document.createElement('iframe');
    const loaded = new Promise((resolve) => {
      frame.onload = resolve;
    });
    frame.src = 'about:blank';
    document.body.append(frame);
    await loaded;
    errors = [];
    frame.contentWindow.addEventListener('error', (event) => {
      errors.push(event.error?.stack || event.message);
    });
    frame.contentWindow.addEventListener('unhandledrejection', (event) => {
      errors.push(String(event.reason));
    });
  });

  afterEach(() => {
    frame.remove();
    expect(errors.join('\n')).to.equal('');
  });

  async function load(path) {
    const script = frame.contentDocument.createElement('script');
    script.type = 'module';
    script.src = path;
    await new Promise((resolve, reject) => {
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Unable to load ${path}`));
      frame.contentDocument.head.append(script);
    });
  }

  function expectRegistered(names) {
    for (const tag of names) {
      expect(frame.contentWindow.customElements.get(tag), tag).to.be.a('function');
    }
  }

  it('registers toolkit and shared controls from one SWC bundle', async () => {
    await load(swcOutput);
    expectRegistered([
      ...tags, 'swc-ai-button', 'swc-button', 'swc-tooltip', 'swc-tabs', 'swc-tab', 'swc-tab-panel',
      'swc-badge', 'swc-close-button', 'swc-ui-icon',
    ]);
  });

  it('reuses element registrations when multiple consumers load the bundle', async () => {
    await load(swcOutput);
    const icon = frame.contentWindow.customElements.get('swc-ui-icon');
    await load(swcOutput);
    expect(frame.contentWindow.customElements.get('swc-ui-icon')).to.equal(icon);
    expectRegistered(['swc-prompt-field', 'swc-close-button']);
  });

  it('preserves tooltip horizontal padding with only the site compatibility styles', async () => {
    const stylesheet = frame.contentDocument.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = '/styles/styles.css';
    await new Promise((resolve, reject) => {
      stylesheet.onload = resolve;
      stylesheet.onerror = () => reject(new Error('Unable to load site styles'));
      frame.contentDocument.head.append(stylesheet);
    });
    await load(swcOutput);
    const tooltip = frame.contentDocument.createElement('swc-tooltip');
    tooltip.textContent = 'Navigation tooltip';
    frame.contentDocument.body.append(tooltip);
    await tooltip.updateComplete;

    const styles = frame.contentWindow.getComputedStyle(
      tooltip.shadowRoot.querySelector('.swc-Tooltip'),
    );
    expect(styles.paddingInlineStart).to.equal('9px');
    expect(styles.paddingInlineEnd).to.equal('9px');
  });

  it('renders prompt, response status, and suggestion compositions', async () => {
    await load(swcOutput);
    expectRegistered(tags);
    frame.contentDocument.body.innerHTML = `
      <swc-prompt-field accessible-label="Message"></swc-prompt-field>
      <swc-response-status>
        <swc-response-status-step>Searching</swc-response-status-step>
      </swc-response-status>
      <swc-suggestion-group>
        <swc-suggestion-item>Summarize this document</swc-suggestion-item>
      </swc-suggestion-group>
    `;
    for (const tag of ['swc-prompt-field', 'swc-response-status', 'swc-suggestion-group']) {
      const element = frame.contentDocument.querySelector(tag);
      await element.updateComplete;
      expect(element.shadowRoot.childElementCount, tag).to.be.greaterThan(0);
    }
    expect(frame.contentDocument.querySelector('swc-prompt-field').shadowRoot.querySelector('textarea'))
      .not.to.equal(null);
  });
});
