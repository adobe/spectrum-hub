import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';

let createPlaygroundCoordinator;

const init = { model: { component: 'button', implementation: 'swc', values: {} } };
const frameId = 'preview-a';

function message(port, type) {
  return new Promise((resolve) => {
    function listener(event) {
      if (event.data.type !== type) { return; }
      port.removeEventListener('message', listener);
      resolve(event.data);
    }
    port.addEventListener('message', listener);
    port.start();
  });
}

function frame(sandbox) {
  const element = document.createElement('iframe');
  if (sandbox !== undefined) { element.setAttribute('sandbox', sandbox); }
  return Object.assign(new EventTarget(), {
    isConnected: true,
    src: `${window.location.origin}/blocks/playground/preview/index.html?frame=${frameId}`,
    contentWindow: { postMessage: sinon.spy() },
    style: {},
    hasAttribute: (name) => element.hasAttribute(name),
    sandbox: element.sandbox,
  });
}

describe('unused playground coordinator', () => {
  let coordinator;
  let listener;
  let mutate;
  let channels;
  let themeRoot;
  let observer;
  let hostWindow;
  let fetchImpl;
  let onError;
  let intersect;
  let visibilityObserver;

  before(async () => {
    ({ createPlaygroundCoordinator } = await import('../../blocks/playground/playground-coordinator.js'));
  });

  beforeEach(() => {
    channels = [];
    themeRoot = document.createElement('div');
    observer = { observe: sinon.spy(), disconnect: sinon.spy() };
    hostWindow = {
      location: window.location,
      addEventListener: sinon.spy((type, callback) => { listener = callback; }),
      removeEventListener: sinon.spy(),
    };
    fetchImpl = sinon.stub();
    onError = sinon.spy();
    visibilityObserver = { observe: sinon.spy(), unobserve: sinon.spy(), disconnect: sinon.spy() };
    coordinator = createPlaygroundCoordinator({
      hostWindow,
      themeRoot,
      fetchImpl,
      createObserver: (callback) => {
        mutate = callback;
        return observer;
      },
      createVisibilityObserver: (callback) => {
        intersect = callback;
        return visibilityObserver;
      },
      createChannel: () => {
        const channel = new MessageChannel();
        channels.push(channel);
        return channel;
      },
    });
  });

  afterEach(() => {
    coordinator?.destroy();
    channels.forEach(({ port1, port2 }) => {
      port1.close();
      port2.close();
    });
    sinon.restore();
  });

  function ready(iframe, id = frameId, overrides = {}) {
    listener({
      source: iframe.contentWindow,
      origin: window.location.origin,
      data: { type: 'shell-ready', frameId: id, protocolVersion: 1 },
      ...overrides,
    });
  }

  async function connect(iframe, options = {}) {
    coordinator.register(iframe, { frameId, init, onError, ...options });
    ready(iframe);
    const port = channels.at(-1).port2;
    await message(port, 'preview-init');
    return port;
  }

  it('creates one listener and observer only when the factory is called', () => {
    expect(hostWindow.addEventListener.calledOnceWith('message')).to.be.true;
    expect(observer.observe.calledOnceWith(themeRoot, {
      attributes: true, attributeFilter: ['class'], childList: true, subtree: true,
    })).to.be.true;
  });

  it('does not expire a lazy frame before it becomes visible or begins loading', async () => {
    const clock = sinon.useFakeTimers();
    const iframe = frame();
    iframe.loading = 'lazy';
    coordinator.register(iframe, { frameId, init, onError });
    await clock.tickAsync(31_000);
    expect(onError.called).to.be.false;
    expect(coordinator.size).to.equal(1);
    expect(visibilityObserver.observe.calledOnceWith(iframe)).to.be.true;
    intersect([{ target: iframe, isIntersecting: true }]);
    await clock.tickAsync(29_999);
    expect(onError.called).to.be.false;
    await clock.tickAsync(1);
    expect(onError.calledOnce).to.be.true;
    expect(onError.firstCall.args[0].phase).to.equal('startup');
    expect(visibilityObserver.unobserve.calledWith(iframe)).to.be.true;
  });

  it('starts a lazy frame deadline when its document loads before intersection', async () => {
    const clock = sinon.useFakeTimers();
    const iframe = frame();
    iframe.loading = 'lazy';
    coordinator.register(iframe, { frameId, init, onError });
    iframe.dispatchEvent(new Event('load'));
    await clock.tickAsync(30_000);
    expect(onError.calledOnce).to.be.true;
    expect(onError.firstCall.args[0].phase).to.equal('startup');
  });

  it('shares concurrent reads, keeps representations separate, and retries rejected reads', async () => {
    fetchImpl.onFirstCall().rejects(new Error('offline'));
    fetchImpl.callsFake(async () => new Response('{"ok":true}'));
    let failure;
    try {
      await coordinator.json('/catalog');
    } catch (error) {
      failure = error;
    }
    expect(failure.message).to.equal('offline');
    const [first, second] = await Promise.all([
      coordinator.json('/catalog'), coordinator.json('/catalog'),
    ]);
    expect(first).to.deep.equal({ ok: true });
    expect(second).to.equal(first);
    expect(await coordinator.json('/catalog')).to.equal(first);
    expect(await coordinator.text('/catalog')).to.equal('{"ok":true}');
    expect(fetchImpl.callCount).to.equal(3);
  });

  it('reports HTTP and parse failures without permanently caching them', async () => {
    fetchImpl.onCall(0).resolves(new Response('unavailable', { status: 503 }));
    fetchImpl.onCall(1).resolves(new Response('invalid json'));
    fetchImpl.onCall(2).resolves(new Response('{"ready":true}'));
    const failures = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await coordinator.json('/catalog');
      } catch (error) {
        failures.push(error);
      }
    }
    // The message has to name the URL and status: it is the only description of the
    // failure that reaches the block's preview-error alert.
    expect(failures[0].message).to.equal('Failed to fetch /catalog: 503');
    expect(failures[1]).to.be.instanceOf(Error);
    expect(await coordinator.json('/catalog')).to.deep.equal({ ready: true });
  });

  it('rejects unknown windows, origins, frame identifiers, and protocol versions', () => {
    const iframe = frame();
    coordinator.register(iframe, { frameId, init, onError });
    ready(iframe, frameId, { source: {} });
    ready(iframe, frameId, { origin: 'https://untrusted.example' });
    ready(iframe, frameId, { origin: 'null' });
    ready(iframe, 'another-frame');
    ready(iframe, frameId, { data: { type: 'shell-ready', frameId, protocolVersion: 2 } });
    expect(channels).to.have.length(0);
    expect(iframe.contentWindow.postMessage.called).to.be.false;
  });

  it('transfers exactly one port to the registered origin and initializes once', async () => {
    const iframe = frame();
    await connect(iframe);
    ready(iframe);
    expect(channels).to.have.length(1);
    const [bootstrap, origin, ports] = iframe.contentWindow.postMessage.firstCall.args;
    expect(bootstrap).to.deep.equal({ type: 'preview-connect', frameId, protocolVersion: 1 });
    expect(origin).to.equal(window.location.origin);
    expect(ports).to.deep.equal([channels[0].port2]);
  });

  it('accepts opaque readiness only from the registered sandboxed frame and transfers one port', async () => {
    const iframe = frame('allow-scripts');
    coordinator.register(iframe, { frameId, init, onError });
    ready(iframe);
    ready(iframe, frameId, { origin: 'https://untrusted.example' });
    ready(iframe, frameId, { origin: 'null', source: frame().contentWindow });
    ready(iframe, 'another-frame', { origin: 'null' });
    ready(iframe, frameId, {
      origin: 'null',
      data: { type: 'shell-ready', frameId, protocolVersion: 2 },
    });
    expect(channels).to.have.length(0);
    expect(iframe.contentWindow.postMessage.called).to.be.false;

    ready(iframe, frameId, { origin: 'null' });
    expect(channels).to.have.length(1);
    expect(await message(channels[0].port2, 'preview-init')).to.deep.equal({
      ...init, type: 'preview-init', frameId,
    });
    ready(iframe, frameId, { origin: 'null' });
    expect(channels).to.have.length(1);
    expect(iframe.contentWindow.postMessage.calledOnce).to.be.true;
    expect(iframe.contentWindow.postMessage.firstCall.args).to.deep.equal([
      { type: 'preview-connect', frameId, protocolVersion: 1 },
      '*',
      [channels[0].port2],
    ]);
  });

  it('rejects opaque readiness when the sandbox retains allow-same-origin', async () => {
    const iframe = frame('allow-scripts allow-same-origin');
    coordinator.register(iframe, { frameId, init, onError });
    ready(iframe, frameId, { origin: 'null' });
    expect(channels).to.have.length(0);
    expect(iframe.contentWindow.postMessage.called).to.be.false;

    ready(iframe);
    expect(channels).to.have.length(1);
    await message(channels[0].port2, 'preview-init');
    expect(iframe.contentWindow.postMessage.firstCall.args[1]).to.equal(window.location.origin);
  });

  it('rejects opaque readiness for a sandboxed frame with a foreign deployment URL', () => {
    const iframe = frame('allow-scripts');
    iframe.src = `https://untrusted.example/blocks/playground/preview/index.html?frame=${frameId}`;
    coordinator.register(iframe, { frameId, init, onError });
    ready(iframe, frameId, { origin: 'null' });
    expect(channels).to.have.length(0);
    expect(iframe.contentWindow.postMessage.called).to.be.false;
  });

  it('delivers queued and subsequent typed updates only to their own frame', async () => {
    const first = frame();
    const second = frame();
    coordinator.register(first, { frameId, init, onError });
    coordinator.register(second, { frameId: 'preview-b', init, onError });
    coordinator.update(first, {
      property: 'disabled', attribute: 'disabled', value: 'yes', controlType: 'switch',
    });
    ready(first);
    const port = channels[0].port2;
    const queued = await message(port, 'prop-update');
    expect(queued).to.deep.equal({
      type: 'prop-update', frameId, property: 'disabled', attribute: 'disabled', value: true,
    });
    const next = message(port, 'prop-update');
    coordinator.update(first, { property: 'label', value: 'no', controlType: 'textfield' });
    expect((await next).value).to.equal('no');
    expect(second.contentWindow.postMessage.called).to.be.false;
  });

  it('broadcasts only root theme changes, including the initial forced scheme', async () => {
    themeRoot.classList.add('dark-scheme');
    const iframe = frame();
    coordinator.register(iframe, { frameId, init, onError });
    ready(iframe);
    const port = channels[0].port2;
    expect((await message(port, 'theme-update')).scheme).to.equal('dark');
    themeRoot.classList.replace('dark-scheme', 'light-scheme');
    const next = message(port, 'theme-update');
    mutate([{ type: 'attributes', target: themeRoot }]);
    expect((await next).scheme).to.equal('light');
  });

  it('accepts notifications only through the dedicated port with a matching frame ID', async () => {
    let resolveMounted;
    const mounted = new Promise((resolve) => { resolveMounted = resolve; });
    const onMounted = sinon.spy(resolveMounted);
    const iframe = frame();
    const port = await connect(iframe, { onMounted });
    listener({
      source: iframe.contentWindow,
      origin: window.location.origin,
      data: { type: 'preview-mounted', frameId },
    });
    port.postMessage({ type: 'preview-mounted', frameId: 'wrong' });
    port.postMessage({ type: 'preview-mounted', frameId });
    await mounted;
    expect(onMounted.calledOnce).to.be.true;
  });

  it('applies valid content heights only to their registered iframe', async () => {
    const first = frame();
    const second = frame();
    coordinator.register(first, { frameId: 'first', init, onError });
    coordinator.register(second, { frameId: 'second', init, onError });
    ready(first, 'first');
    ready(second, 'second');
    const firstPort = channels[0].port2;
    const secondPort = channels[1].port2;
    await Promise.all([
      message(firstPort, 'preview-init'),
      message(secondPort, 'preview-init'),
    ]);

    firstPort.postMessage({ type: 'preview-size', frameId: 'first', height: 432 });
    secondPort.postMessage({ type: 'preview-size', frameId: 'second', height: 520 });
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(first.style.blockSize).to.equal('432px');
    expect(second.style.blockSize).to.equal('520px');

    firstPort.postMessage({ type: 'preview-size', frameId: 'first', height: -1 });
    firstPort.postMessage({ type: 'preview-size', frameId: 'first', height: 0 });
    firstPort.postMessage({ type: 'preview-size', frameId: 'first', height: '600' });
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(first.style.blockSize).to.equal('432px');
  });

  it('surfaces adapter errors and unregisters the failed frame', async () => {
    const iframe = frame();
    let resolveError;
    const failed = new Promise((resolve) => { resolveError = resolve; });
    const port = await connect(iframe, { onError: sinon.spy(resolveError) });
    port.postMessage({ type: 'preview-error', frameId, phase: 'mount', message: 'Cannot render' });
    expect(await failed).to.include({ phase: 'mount', message: 'Cannot render' });
    expect(coordinator.size).to.equal(0);
  });

  it('reports a rejected initialization promise even before shell readiness', async () => {
    coordinator.register(frame(), {
      frameId, initPromise: Promise.reject(new Error('Catalog unavailable')), onError,
    });
    await Promise.resolve();
    expect(onError.calledOnce).to.be.true;
    expect(onError.firstCall.args[0]).to.include({
      phase: 'initialization', message: 'Catalog unavailable',
    });
  });

  it('rejects initialization that supplies an arbitrary adapter URL', async () => {
    coordinator.register(frame(), {
      frameId, init: { ...init, adapterUrl: 'https://untrusted.example/code.js' }, onError,
    });
    await Promise.resolve();
    expect(onError.calledOnce).to.be.true;
    expect(coordinator.size).to.equal(0);
  });

  it('bounds startup and closes timed-out frames', async () => {
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    coordinator.register(frame(), { frameId, init, onError });
    await clock.tickAsync(30_000);
    expect(onError.calledOnce).to.be.true;
    expect(onError.firstCall.args[0].phase).to.equal('startup');
    expect(coordinator.size).to.equal(0);
  });

  it('cancels the startup timeout once the preview mounts', async () => {
    const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let resolveMounted;
    const mounted = new Promise((resolve) => { resolveMounted = resolve; });
    const port = await connect(frame(), { onMounted: resolveMounted });
    port.postMessage({ type: 'preview-mounted', frameId });
    await mounted;
    await clock.tickAsync(30_000);
    expect(onError.called).to.be.false;
    expect(coordinator.size).to.equal(1);
  });

  it('invalidates navigation after the initial load without reconnecting', async () => {
    const iframe = frame();
    await connect(iframe);
    iframe.dispatchEvent(new Event('load'));
    expect(coordinator.size).to.equal(1);
    iframe.dispatchEvent(new Event('load'));
    ready(iframe);
    expect(coordinator.size).to.equal(0);
    expect(channels).to.have.length(1);
    expect(onError.firstCall.args[0].phase).to.equal('navigation');
  });

  it('unregisters removed frames and ignores late initialization', async () => {
    let resolveInit;
    const initPromise = new Promise((resolve) => { resolveInit = resolve; });
    const iframe = frame();
    coordinator.register(iframe, { frameId, initPromise, onError });
    iframe.isConnected = false;
    mutate([{ type: 'childList' }]);
    resolveInit(init);
    await Promise.resolve();
    ready(iframe);
    expect(coordinator.size).to.equal(0);
    expect(channels).to.have.length(0);
    expect(onError.called).to.be.false;
  });

  it('cleans up listeners and registrations idempotently', () => {
    const iframe = frame();
    const unregister = coordinator.register(iframe, { frameId, init, onError });
    unregister();
    unregister();
    coordinator.destroy();
    coordinator.destroy();
    expect(coordinator.size).to.equal(0);
    expect(observer.disconnect.calledOnce).to.be.true;
    expect(hostWindow.removeEventListener.calledOnceWith('message')).to.be.true;
  });

  it('does not let an old unregister callback retire a replacement registration', () => {
    const iframe = frame();
    const unregister = coordinator.register(iframe, { frameId, init, onError });
    unregister();
    coordinator.register(iframe, { frameId: 'replacement', init, onError });
    unregister();
    expect(coordinator.size).to.equal(1);
  });

  it('does not let a retired initialization rejection fail a replacement registration', async () => {
    let reject;
    const initPromise = new Promise((resolve, rejectInit) => { reject = rejectInit; });
    const iframe = frame();
    const unregister = coordinator.register(iframe, { frameId, initPromise, onError });
    unregister();
    coordinator.register(iframe, { frameId: 'replacement', init, onError });
    reject(new Error('Retired initialization'));
    await Promise.resolve();
    expect(coordinator.size).to.equal(1);
    expect(onError.called).to.be.false;
  });
});
