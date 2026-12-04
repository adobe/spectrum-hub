import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

let startPreviewShell;
const frameId = 'shell-test';
const init = {
  type: 'preview-init',
  frameId,
  model: { component: 'button', implementation: 'swc', values: {} },
};

function receive(port, type) {
  return new Promise((resolve) => {
    function listener({ data }) {
      if (data.type !== type) { return; }
      port.removeEventListener('message', listener);
      resolve(data);
    }
    port.addEventListener('message', listener);
    port.start();
  });
}

describe('unused shared preview shell', () => {
  let hostWindow;
  let ownerDocument;
  let listeners;
  let adapter;
  let importAdapter;
  let resize;
  let resizeObserver;
  let shell;
  let channels;

  before(async () => {
    ({ startPreviewShell } = await import('../../blocks/playground/preview/preview-shell.js'));
  });

  beforeEach(() => {
    channels = [];
    resizeObserver = { observe: sinon.spy(), disconnect: sinon.spy() };
    listeners = new Map();
    ownerDocument = document.implementation.createHTMLDocument('Preview');
    ownerDocument.body.innerHTML = `
      <main>
        <div id="mount" aria-busy="true"><p role="status">Loading component preview...</p></div>
        <p id="preview-error" role="alert" hidden></p>
      </main>`;
    hostWindow = {
      location: {
        href: `${window.location.origin}/blocks/playground/preview/index.html?frame=${frameId}`,
      },
      parent: { postMessage: sinon.spy() },
      getComputedStyle: sinon.stub().returns({ paddingTop: '16px', paddingBottom: '16px' }),
      addEventListener: (type, callback) => listeners.set(type, callback),
      removeEventListener: sinon.spy((type) => listeners.delete(type)),
    };
    adapter = {
      update: sinon.stub(), updateTheme: sinon.stub(), destroy: sinon.spy(),
    };
    importAdapter = sinon.stub().resolves({ init: sinon.stub().resolves(adapter) });
  });

  afterEach(() => {
    shell?.destroy();
    channels.forEach(({ port1, port2 }) => {
      port1.close();
      port2.close();
    });
  });

  function start() {
    shell = startPreviewShell({
      hostWindow,
      ownerDocument,
      importAdapter,
      createResizeObserver: (callback) => {
        resize = callback;
        return resizeObserver;
      },
    });
  }

  function connect(overrides = {}) {
    const channel = new MessageChannel();
    channels.push(channel);
    listeners.get('message')?.({
      source: hostWindow.parent,
      origin: window.location.origin,
      data: { type: 'preview-connect', frameId, protocolVersion: 1 },
      ports: [channel.port2],
      ...overrides,
    });
    return channel.port1;
  }

  it('announces readiness to its own deployment origin without importing an adapter', () => {
    start();
    expect(hostWindow.parent.postMessage.calledOnceWith({
      type: 'shell-ready', frameId, protocolVersion: 1,
    }, window.location.origin)).to.be.true;
    expect(importAdapter.called).to.be.false;
  });

  it('preserves the mounted adapter when the document enters the back-forward cache', async () => {
    start();
    const port = connect();
    const mounted = receive(port, 'preview-mounted');
    port.postMessage(init);
    await mounted;
    listeners.get('pagehide')({ persisted: true });
    expect(adapter.destroy.called).to.be.false;
    port.postMessage({ type: 'prop-update', frameId, property: 'label', value: 'Restored' });
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(adapter.update.calledWithMatch({ value: 'Restored' })).to.be.true;
  });

  it('does not accept a wrong parent, origin, frame ID, version, or missing port', async () => {
    start();
    for (const overrides of [
      { source: {} },
      { origin: 'https://untrusted.example' },
      { origin: 'null' },
      { data: { type: 'preview-connect', frameId: 'other', protocolVersion: 1 } },
      { data: { type: 'preview-connect', frameId, protocolVersion: 2 } },
      { ports: [] },
    ]) {
      const port = connect(overrides);
      port.postMessage(init);
    }
    const port = connect();
    const mounted = receive(port, 'preview-mounted');
    port.postMessage(init);
    await mounted;
    expect(importAdapter.calledOnce).to.be.true;
  });

  it('selects a local adapter and applies queued updates and the latest theme after mounting', async () => {
    let resolveInit;
    let signalInit;
    const started = new Promise((resolve) => { signalInit = resolve; });
    const adapterModule = {
      init: sinon.stub().callsFake(() => {
        signalInit();
        return new Promise((resolve) => { resolveInit = resolve; });
      }),
    };
    importAdapter.resolves(adapterModule);
    start();
    const port = connect();
    const mounted = receive(port, 'preview-mounted');
    port.postMessage({ type: 'prop-update', frameId, property: 'label', value: 'yes' });
    port.postMessage({ type: 'theme-update', frameId, scheme: 'light' });
    port.postMessage({ type: 'theme-update', frameId, scheme: 'dark' });
    port.postMessage(init);
    await started;
    port.postMessage({ type: 'prop-update', frameId, property: 'disabled', value: true });
    resolveInit(adapter);
    await mounted;
    expect(importAdapter.firstCall.args[0]).to.equal(
      `${window.location.origin}/deps/swc/playground/swc-preview.js`,
    );
    expect(adapterModule.init.firstCall.args[0].model).to.deep.equal(init.model);
    expect(adapter.update.firstCall.args[0]).to.include({ property: 'label', value: 'yes' });
    expect(adapter.updateTheme.calledWith('dark')).to.be.true;
    expect(ownerDocument.getElementById('mount').getAttribute('aria-busy')).to.equal('false');
  });

  it('reports the content height after mount and when the preview content resizes', async () => {
    const mount = ownerDocument.getElementById('mount');
    let contentHeight = 248;
    sinon.stub(mount, 'getBoundingClientRect').callsFake(() => ({ height: contentHeight }));
    sinon.stub(mount, 'scrollHeight').get(() => contentHeight);
    start();
    const port = connect();
    const mounted = receive(port, 'preview-mounted');
    const initialSize = receive(port, 'preview-size');
    port.postMessage(init);
    await mounted;
    expect((await initialSize).height).to.equal(280);
    expect(resizeObserver.observe.calledOnceWith(mount)).to.be.true;

    contentHeight = 400;
    const resized = receive(port, 'preview-size');
    resize([{ target: mount }]);
    expect((await resized).height).to.equal(432);
  });

  it('disconnects the content observer when the shell is destroyed', async () => {
    start();
    const port = connect();
    const mounted = receive(port, 'preview-mounted');
    port.postMessage(init);
    await mounted;
    shell.destroy();
    expect(resizeObserver.disconnect.calledOnce).to.be.true;
  });

  it('ignores a second bootstrap and a duplicate initialization', async () => {
    start();
    const port = connect();
    const mounted = receive(port, 'preview-mounted');
    port.postMessage(init);
    await mounted;
    connect().postMessage(init);
    port.postMessage(init);
    const updated = new Promise((resolve) => { adapter.update.callsFake(resolve); });
    port.postMessage({ type: 'prop-update', frameId, property: 'label', value: 'ready' });
    await updated;
    expect(importAdapter.calledOnce).to.be.true;
  });

  it('rejects arbitrary adapter URLs without importing them', async () => {
    start();
    const port = connect();
    const failed = receive(port, 'preview-error');
    port.postMessage({ ...init, adapterUrl: 'https://untrusted.example/code.js' });
    expect((await failed).phase).to.equal('protocol');
    expect(importAdapter.called).to.be.false;
    const error = ownerDocument.getElementById('preview-error');
    expect(error.hidden).to.be.false;
    expect(error.textContent).to.contain('Invalid');
  });

  it('does not mount an unsupported implementation', async () => {
    start();
    const port = connect();
    const failed = receive(port, 'preview-error');
    port.postMessage({ ...init, model: { component: 'button', implementation: '__proto__' } });
    expect((await failed).phase).to.equal('protocol');
    expect(importAdapter.called).to.be.false;
  });

  ['ios', 'android'].forEach((implementation) => {
    it(`rejects retired ${implementation} image previews before importing code`, async () => {
      start();
      const port = connect();
      const response = new Promise((resolve) => {
        port.onmessage = ({ data }) => resolve(data);
      });
      port.postMessage({ ...init, model: { component: 'button', implementation } });
      expect(await response).to.include({ type: 'preview-error', phase: 'protocol' });
      expect(importAdapter.called).to.be.false;
    });
  });

  it('reports module loading failures with accessible error text', async () => {
    importAdapter.rejects(new Error('adapter unavailable'));
    start();
    const port = connect();
    const failed = receive(port, 'preview-error');
    port.postMessage(init);
    expect(await failed).to.include({ phase: 'adapter-load', message: 'adapter unavailable' });
    expect(ownerDocument.getElementById('preview-error').textContent).to.contain('adapter unavailable');
  });

  ['fragment-parse', 'runtime-import', null].forEach((phase) => {
    it(`reports ${phase ?? 'mount'} when adapter initialization rejects`, async () => {
      const error = new Error('Adapter initialization failed');
      if (phase) { error.phase = phase; }
      importAdapter.resolves({ init: sinon.stub().rejects(error) });
      start();
      const port = connect();
      const failed = receive(port, 'preview-error');
      port.postMessage(init);
      expect(await failed).to.include({
        phase: phase ?? 'mount', message: 'Adapter initialization failed',
      });
      expect(ownerDocument.getElementById('preview-error').textContent)
        .to.equal(`Preview unavailable (${phase ?? 'mount'}): Adapter initialization failed`);
    });
  });

  ['returns no instance', 'rejects'].forEach((outcome) => {
    it(`preserves the first reported error when adapter initialization ${outcome}`, async () => {
      importAdapter.resolves({
        init: async ({ reportError }) => {
          reportError('runtime', new Error('Required stylesheet failed'));
          if (outcome === 'rejects') { throw new Error('Initialization stopped'); }
        },
      });
      start();
      const port = connect();
      const notify = sinon.spy(channels[0].port2, 'postMessage');
      const failed = receive(port, 'preview-error');
      port.postMessage(init);
      expect(await failed).to.include({ phase: 'runtime', message: 'Required stylesheet failed' });
      expect(ownerDocument.getElementById('preview-error').textContent)
        .to.equal('Preview unavailable (runtime): Required stylesheet failed');
      expect(notify.calledOnce).to.be.true;
      expect(ownerDocument.getElementById('mount').getAttribute('aria-busy')).to.equal('false');
    });
  });

  it('releases an adapter returned after reporting an initialization error', async () => {
    importAdapter.resolves({
      init: async ({ reportError }) => {
        reportError('runtime', new Error('Required stylesheet failed'));
        return adapter;
      },
    });
    start();
    const port = connect();
    const notify = sinon.spy(channels[0].port2, 'postMessage');
    const failed = receive(port, 'preview-error');
    port.postMessage(init);
    await failed;
    expect(adapter.destroy.calledOnce).to.be.true;
    expect(adapter.updateTheme.called).to.be.false;
    expect(notify.calledOnce).to.be.true;
    expect(ownerDocument.getElementById('preview-error').textContent)
      .to.equal('Preview unavailable (runtime): Required stylesheet failed');
  });

  ['update', 'updateTheme'].forEach((method) => {
    it(`releases resources from a rejected adapter missing ${method}`, async () => {
      const onResource = sinon.spy();
      adapter[method] = undefined;
      adapter.destroy = sinon.spy(() => {
        ownerDocument.removeEventListener('preview-resource', onResource);
      });
      importAdapter.resolves({
        init: () => {
          ownerDocument.addEventListener('preview-resource', onResource);
          return adapter;
        },
      });
      start();
      const port = connect();
      const notify = sinon.spy(channels[0].port2, 'postMessage');
      const failed = receive(port, 'preview-error');
      port.postMessage(init);
      expect(await failed).to.include({
        phase: 'mount',
        message: 'Preview adapter must implement update, updateTheme, and destroy.',
      });
      ownerDocument.dispatchEvent(new Event('preview-resource'));
      expect(onResource.called).to.be.false;
      expect(adapter.destroy.calledOnce).to.be.true;
      expect(notify.calledOnce).to.be.true;
      expect(ownerDocument.getElementById('preview-error').hidden).to.be.false;
      shell.destroy();
      expect(adapter.destroy.calledOnce).to.be.true;
    });
  });

  it('cleans up an invalid adapter without replacing its reported initialization error', async () => {
    importAdapter.resolves({
      init: ({ reportError }) => {
        reportError('mount', new Error('Original adapter failure'));
        return { destroy: adapter.destroy };
      },
    });
    start();
    const port = connect();
    const notify = sinon.spy(channels[0].port2, 'postMessage');
    const failed = receive(port, 'preview-error');
    port.postMessage(init);
    expect(await failed).to.include({ phase: 'mount', message: 'Original adapter failure' });
    expect(ownerDocument.getElementById('preview-error').textContent).to.contain('Original adapter failure');
    expect(adapter.destroy.calledOnce).to.be.true;
    expect(notify.calledOnce).to.be.true;
  });

  it('reports mount and update failures instead of claiming the preview mounted', async () => {
    adapter.update.throws(new Error('invalid property'));
    start();
    const port = connect();
    const mounted = receive(port, 'preview-mounted');
    port.postMessage(init);
    await mounted;
    const failed = receive(port, 'preview-error');
    port.postMessage({ type: 'prop-update', frameId, property: 'size', value: 24 });
    expect(await failed).to.include({ phase: 'update', message: 'invalid property' });
  });

  it('preserves an error reported while applying queued controls and stops mounting', async () => {
    let context;
    importAdapter.resolves({
      init: (options) => {
        context = options;
        return adapter;
      },
    });
    adapter.update.callsFake(() => {
      context.reportError('update', new Error('Rejected queued control'));
    });
    start();
    const port = connect();
    const failed = receive(port, 'preview-error');
    port.postMessage({ type: 'prop-update', frameId, property: 'label', value: 'first' });
    port.postMessage({ type: 'prop-update', frameId, property: 'label', value: 'second' });
    port.postMessage(init);
    expect(await failed).to.include({ phase: 'update', message: 'Rejected queued control' });
    expect(ownerDocument.getElementById('preview-error').textContent).to.contain('Rejected queued control');
    expect(adapter.update.calledOnce).to.be.true;
    expect(adapter.updateTheme.called).to.be.false;
    expect(adapter.destroy.calledOnce).to.be.true;
  });

  it('does not announce success after an adapter reports an initial theme error', async () => {
    let context;
    importAdapter.resolves({
      init: (options) => {
        context = options;
        return adapter;
      },
    });
    adapter.updateTheme.callsFake(() => {
      context.reportError('update', new Error('Rejected initial theme'));
    });
    start();
    const port = connect();
    const notify = sinon.spy(channels[0].port2, 'postMessage');
    const failed = receive(port, 'preview-error');
    port.postMessage(init);
    await failed;
    expect(notify.calledOnce).to.be.true;
    expect(adapter.destroy.calledOnce).to.be.true;
  });

  it('destroys a late adapter when the page leaves during asynchronous initialization', async () => {
    let resolveInit;
    let signalInit;
    const started = new Promise((resolve) => { signalInit = resolve; });
    importAdapter.resolves({
      init: () => {
        signalInit();
        return new Promise((resolve) => { resolveInit = resolve; });
      },
    });
    start();
    const port = connect();
    port.postMessage(init);
    await started;
    listeners.get('pagehide')();
    resolveInit(adapter);
    await Promise.resolve();
    expect(adapter.destroy.calledOnce).to.be.true;
    expect(adapter.updateTheme.called).to.be.false;
  });

  it('closes the connection and destroys the mounted adapter once on pagehide', async () => {
    start();
    const port = connect();
    const mounted = receive(port, 'preview-mounted');
    port.postMessage(init);
    await mounted;
    listeners.get('pagehide')();
    shell.destroy();
    expect(adapter.destroy.calledOnce).to.be.true;
    expect(hostWindow.removeEventListener.calledWith('message')).to.be.true;
    expect(hostWindow.removeEventListener.calledWith('pagehide')).to.be.true;
  });
});
