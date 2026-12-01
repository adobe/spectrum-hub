import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { NONE_OPTION } from '../../deps/shared/playground/unset-control-options.js';

let init;

describe('unused SWC preview adapter', () => {
  let ownerDocument;
  let mount;
  let define;
  let reportError;
  let reportDiagnostic;
  let preference;
  let adapter;

  before(async () => {
    ({ init } = await import('../../deps/swc/playground/swc-preview.js'));
  });

  beforeEach(() => {
    ownerDocument = document.implementation.createHTMLDocument('Preview');
    mount = ownerDocument.createElement('div');
    ownerDocument.body.append(mount);
    define = sinon.stub().resolves();
    reportError = sinon.spy();
    reportDiagnostic = sinon.spy();
    preference = Object.assign(new EventTarget(), { matches: false });
  });

  afterEach(() => {
    adapter?.destroy();
    adapter = null;
    sinon.restore();
  });

  async function start(component, snippetMarkup, extra = {}) {
    adapter = await init({
      model: { component, snippetMarkup, ...extra },
      mount,
      define,
      reportError,
      reportDiagnostic,
      ownerDocument,
      media: () => preference,
    });
    return mount.querySelector(`swc-${component}`) ?? mount.firstElementChild;
  }

  it('defines fragment families and applies typed initial and subsequent controls', async () => {
    const root = await start('tabs', '<swc-tabs><swc-tab>First</swc-tab></swc-tabs>', {
      descriptors: [{ property: 'isDisabled', attribute: 'disabled' }],
      values: { isDisabled: true },
    });

    expect(define.calledWith('tabs')).to.be.true;
    expect(define.calledWith('tab')).to.be.true;
    expect(root.hasAttribute('disabled')).to.be.true;
    adapter.update({ property: 'isDisabled', attribute: 'disabled', value: false });
    expect(root.hasAttribute('disabled')).to.be.false;
    adapter.update({ property: 'size', attribute: 'size', value: NONE_OPTION });
    expect(root.hasAttribute('size')).to.be.false;
    adapter.update({ property: 'label', attribute: null, value: 'Changed' });
    expect(root.textContent).to.equal('Changed');
  });

  it('starts stylesheet loading before waiting for component definitions', async () => {
    define.callsFake(async () => {
      expect(ownerDocument.head.querySelectorAll('link[rel="stylesheet"]').length).to.equal(2);
    });
    await start('button', '<swc-button>Save</swc-button>');
  });

  it('does not execute or retain arbitrary snippet scripts or inline handlers', async () => {
    const root = await start('button', `<script>window.unapprovedSnippet = true;</script>
      <swc-button onclick="window.unapprovedSnippet = true">Save</swc-button>`);
    root.click();
    expect(mount.querySelector('script')).to.equal(null);
    expect(root.hasAttribute('onclick')).to.be.false;
    expect(window.unapprovedSnippet).to.equal(undefined);
  });

  it('uses the existing conversation-turn state updater and disconnects it on destroy', async () => {
    const root = await start('conversation-turn', `<swc-conversation-turn type="system">
      <swc-user-message>Question</swc-user-message></swc-conversation-turn>`);
    expect(root.querySelector('swc-system-message')).to.exist;
    adapter.update({ property: 'type', attribute: 'type', value: 'user' });
    await Promise.resolve();
    expect(root.querySelector('swc-user-message').textContent).to.equal('Question');
    adapter.destroy();
    root.setAttribute('type', 'system');
    await Promise.resolve();
    expect(root.querySelector('swc-system-message')).to.equal(null);
    expect(mount.children.length).to.equal(0);
    expect(ownerDocument.head.querySelector('link')).to.equal(null);
  });

  it('keeps response-status labels, descriptions, and steps aligned across state changes', async () => {
    const root = await start('response-status', `<swc-response-status status="active">
      <span slot="label">Searching</span><swc-response-status-step status="active">
      <span slot="description">Original description</span></swc-response-status-step>
      </swc-response-status>`);
    adapter.update({ property: 'status', attribute: 'status', value: 'complete' });
    await Promise.resolve();
    expect(root.querySelector('[slot="label"]').textContent).to.equal('Thought for 9 seconds');
    expect(root.querySelectorAll('swc-response-status-step').length).to.equal(2);
    adapter.update({ property: 'status', attribute: 'status', value: 'stopped' });
    await Promise.resolve();
    expect(root.querySelector('[slot="label"]').textContent).to.equal('You stopped the response');
    expect(root.querySelector('[slot="description"]').textContent).to.contain('Interrupted');
    expect(root.querySelectorAll('swc-response-status-step').length).to.equal(1);
    adapter.update({ property: 'status', attribute: 'status', value: 'active' });
    await Promise.resolve();
    expect(root.querySelector('[slot="description"]').textContent).to.equal('Original description');
  });

  it('restores the approved popover dismiss interaction without executing inline code', async () => {
    const root = await start('popover', `<swc-button id="anchor">Open</swc-button>
      <swc-popover for="anchor"><swc-button onclick="this.closest('swc-popover').open = false">
      Dismiss</swc-button></swc-popover>`);
    root.open = true;
    root.querySelector('swc-button').click();
    expect(root.open).to.be.false;
    expect(root.getAttribute('for')).to.equal('anchor');
  });

  it('does not call the native popover API for a custom open attribute', async () => {
    const root = await start('tooltip', '<swc-tooltip open>Help</swc-tooltip>');
    expect(root.hasAttribute('open')).to.be.true;
  });

  it('resolves snippet image resources relative to their original SWC directory', async () => {
    const root = await start('card', '<swc-card><img src="./images/card-preview.jpg" alt=""></swc-card>');
    expect(root.querySelector('img').getAttribute('src'))
      .to.equal(`${window.location.origin}/deps/swc/playground/images/card-preview.jpg`);
  });

  it('follows forced and system themes and removes the preference listener', async () => {
    await start('button', '<swc-button>Save</swc-button>');
    adapter.updateTheme('dark');
    expect(ownerDocument.body.classList.contains('swc-theme--dark')).to.be.true;
    adapter.updateTheme(null);
    expect(ownerDocument.body.classList.contains('swc-theme--light')).to.be.true;
    preference.matches = true;
    preference.dispatchEvent(new Event('change'));
    expect(ownerDocument.body.classList.contains('swc-theme--dark')).to.be.true;
    adapter.destroy();
    preference.matches = false;
    preference.dispatchEvent(new Event('change'));
    expect(ownerDocument.body.classList.contains('swc-theme--dark')).to.be.false;
  });

  it('reports secondary definition errors but rejects a failed primary definition', async () => {
    define.withArgs('tab').rejects(new Error('Secondary definition unavailable'));
    await start('tabs', '<swc-tabs><swc-tab>First</swc-tab></swc-tabs>');
    expect(reportDiagnostic.firstCall.args[0]).to.include({
      phase: 'runtime-import', message: 'Could not define swc-tab: Secondary definition unavailable',
    });
    adapter.destroy();
    const failure = new Error('Primary definition unavailable');
    define.withArgs('tabs').rejects(failure);
    let caught;
    try {
      await start('tabs', '<swc-tabs></swc-tabs>');
    } catch (error) {
      caught = error;
    }
    expect(caught).to.include({ phase: 'runtime-import', message: 'Primary definition unavailable' });
    expect(caught.cause).to.equal(failure);
    expect(ownerDocument.head.querySelector('link')).to.equal(null);
    expect(mount.children.length).to.equal(0);
  });

  it('tags missing or script-only markup before defining components', async () => {
    for (const markup of ['', '<script>window.unapprovedSnippet = true;</script>']) {
      let caught;
      try {
        await start('button', markup);
      } catch (error) {
        caught = error;
      }
      expect(caught).to.be.instanceOf(Error);
      expect(caught.phase).to.equal('fragment-parse');
      expect(define.called).to.be.false;
      expect(mount.children.length).to.equal(0);
    }
  });

  it('tags mounting failures separately from component definition failures', async () => {
    const failure = new Error('Could not attach styles');
    sinon.stub(ownerDocument.head, 'append').throws(failure);
    let caught;
    try {
      await start('button', '<swc-button>Save</swc-button>');
    } catch (error) {
      caught = error;
    }
    expect(caught).to.include({ phase: 'mount', message: 'Could not attach styles' });
    expect(caught.cause).to.equal(failure);
    expect(define.called).to.be.false;
    expect(mount.children.length).to.equal(0);
  });

  it('reports stylesheet failure and detaches its error handler on cleanup', async () => {
    await start('button', '<swc-button>Save</swc-button>');
    const link = ownerDocument.head.querySelector('link[rel="stylesheet"]');
    link.dispatchEvent(new Event('error'));
    expect(reportError.firstCall.args[0]).to.equal('stylesheet-load');
    expect(reportError.firstCall.args[1].message).to.contain(link.href);
    adapter.destroy();
    link.dispatchEvent(new Event('error'));
    expect(reportError.calledOnce).to.be.true;
  });
});
