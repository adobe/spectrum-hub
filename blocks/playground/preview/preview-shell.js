import {
  PROTOCOL_VERSION, adapterPath, isPreviewInit, isPropUpdate, isThemeUpdate, matchesFrame,
} from './preview-message-contract.js';

export function startPreviewShell({
  hostWindow = window,
  ownerDocument = document,
  importAdapter = (url) => import(url),
  createResizeObserver = (callback) => new hostWindow.ResizeObserver(callback),
} = {}) {
  const shellUrl = new URL(hostWindow.location.href);
  const frameId = shellUrl.searchParams.get('frame');
  const parentOrigin = shellUrl.origin;
  const mount = ownerDocument.getElementById('mount');
  const errorStatus = ownerDocument.getElementById('preview-error');
  const pending = [];
  let scheme = null;
  let port;
  let adapter;
  let sizeObserver;
  let lastReportedHeight;
  let initialized = false;
  let destroyed = false;
  let failed = false;

  function stopObservingSize() {
    sizeObserver?.disconnect();
    sizeObserver = null;
  }

  function reportSize() {
    if (destroyed || failed || !port || !adapter) { return; }
    const mountHeight = Math.max(mount.getBoundingClientRect().height, mount.scrollHeight);
    const style = hostWindow.getComputedStyle(ownerDocument.body);
    const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
    const height = Math.ceil(mountHeight + padding);
    if (!Number.isSafeInteger(height) || height <= 0 || height === lastReportedHeight) { return; }
    lastReportedHeight = height;
    port.postMessage({ type: 'preview-size', frameId, height });
  }

  function displayError(phase, error) {
    errorStatus.textContent = `Preview unavailable (${phase}): ${error?.message ?? String(error)}`;
    errorStatus.hidden = false;
    mount.setAttribute('aria-busy', 'false');
  }

  function release(instance) {
    try {
      instance.destroy();
    } catch (error) {
      displayError('cleanup', error);
      // eslint-disable-next-line no-console -- Keep teardown failures observable.
      console.error(error);
    }
  }

  function reportError(phase, error) {
    if (destroyed || failed) { return; }
    failed = true;
    pending.length = 0;
    stopObservingSize();
    displayError(phase, error);
    const mounted = adapter;
    adapter = null;
    if (mounted) { release(mounted); }
    port?.postMessage({
      type: 'preview-error', frameId, phase, message: error?.message ?? String(error),
    });
  }

  function reportDiagnostic(diagnostic) {
    if (!destroyed && !failed && typeof diagnostic?.message === 'string') {
      port.postMessage({ ...diagnostic, type: 'preview-diagnostic', frameId });
    }
  }

  async function initialize(message) {
    initialized = true;
    const base = new URL('../../../', shellUrl);
    let module;
    try {
      module = await importAdapter(new URL(adapterPath(message.model.implementation), base).href);
    } catch (error) {
      reportError('adapter-load', error);
      return;
    }
    if (destroyed || failed) { return; }
    try {
      mount.replaceChildren();
      const instance = await module.init({
        model: message.model,
        runtime: message.runtime,
        mount,
        ownerDocument,
        document: ownerDocument,
        reportError,
        reportDiagnostic,
      });
      if (destroyed || failed) {
        if (typeof instance?.destroy === 'function') { release(instance); }
        return;
      }
      if (!instance || !['update', 'updateTheme', 'destroy']
        .every((method) => typeof instance[method] === 'function')) {
        if (typeof instance?.destroy === 'function') { release(instance); }
        throw new Error('Preview adapter must implement update, updateTheme, and destroy.');
      }
      adapter = instance;
      for (const propertyUpdate of pending.splice(0)) {
        adapter.update(propertyUpdate);
        if (destroyed || failed) { return; }
      }
      adapter.updateTheme(scheme);
      if (destroyed || failed) { return; }
      mount.setAttribute('aria-busy', 'false');
      port.postMessage({ type: 'preview-mounted', frameId });
      sizeObserver = createResizeObserver(reportSize);
      sizeObserver.observe(mount);
      reportSize();
    } catch (error) {
      reportError(error?.phase ?? 'mount', error);
    }
  }

  function update({ data }) {
    if (destroyed || failed || !matchesFrame(data, frameId)) { return; }
    if (data.type === 'preview-init') {
      if (initialized) { return; }
      if (!isPreviewInit(data)) {
        reportError('protocol', new Error('Invalid playground initialization payload.'));
        return;
      }
      initialize(data);
      return;
    }
    try {
      if (data.type === 'prop-update' && isPropUpdate(data)) {
        if (adapter) {
          adapter.update(data);
        } else {
          pending.push(data);
        }
      } else if (data.type === 'theme-update' && isThemeUpdate(data)) {
        scheme = data.scheme;
        adapter?.updateTheme(scheme);
      } else {
        reportError('protocol', new Error('Invalid playground command.'));
      }
    } catch (error) {
      reportError('update', error);
    }
  }

  function connect(event) {
    if (destroyed || port || event.source !== hostWindow.parent || event.origin !== parentOrigin
      || !matchesFrame(event.data, frameId) || event.data.type !== 'preview-connect'
      || event.data.protocolVersion !== PROTOCOL_VERSION || event.ports.length !== 1) { return; }
    [port] = event.ports;
    port.onmessage = update;
    hostWindow.removeEventListener('message', connect);
  }

  function destroy(event) {
    if (event?.persisted) { return; }
    if (destroyed) { return; }
    destroyed = true;
    hostWindow.removeEventListener('message', connect);
    hostWindow.removeEventListener('pagehide', destroy);
    stopObservingSize();
    pending.length = 0;
    if (port) {
      port.onmessage = null;
      port.close();
    }
    const mounted = adapter;
    adapter = null;
    if (mounted) { release(mounted); }
  }

  if (!frameId || parentOrigin === 'null' || hostWindow.parent === hostWindow) {
    displayError('initialization', new Error('Open the preview inside its registered playground frame.'));
    return { destroy };
  }
  hostWindow.addEventListener('message', connect);
  hostWindow.addEventListener('pagehide', destroy);
  hostWindow.parent.postMessage({
    type: 'shell-ready', frameId, protocolVersion: PROTOCOL_VERSION,
  }, parentOrigin);
  return { destroy };
}
