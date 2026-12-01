import {
  PROTOCOL_VERSION, isNotification, isPreviewInit, isPropUpdate, matchesFrame,
} from './preview/preview-message-contract.js';

const FREEFORM_CONTROLS = new Set(['textfield', 'slider']);

function forcedScheme(root) {
  if (root.classList.contains('dark-scheme')) { return 'dark'; }
  if (root.classList.contains('light-scheme')) { return 'light'; }
  return null;
}

function normalizedValue(value, controlType) {
  if (FREEFORM_CONTROLS.has(controlType)) { return value; }
  if (value === 'yes') { return true; }
  if (value === 'no') { return false; }
  return value;
}

export function createPlaygroundCoordinator({
  hostWindow = window,
  themeRoot = document.body,
  fetchImpl = (...args) => fetch(...args),
  createObserver = (callback) => new MutationObserver(callback),
  createVisibilityObserver = (callback) => new IntersectionObserver(callback),
  createChannel = () => new MessageChannel(),
} = {}) {
  const cache = new Map();
  const frames = new Map();
  let destroyed = false;
  let visibilityObserver;

  function cached(url, format) {
    if (destroyed) { throw new Error('Playground coordinator is destroyed.'); }
    const key = `${format}:${url}`;
    if (!cache.has(key)) {
      const request = Promise.resolve()
        .then(() => fetchImpl(url))
        .then((response) => {
          if (!response.ok) { throw new Error(`Failed to fetch ${url}: ${response.status}`); }
          return response[format]();
        })
        .catch((error) => {
          if (cache.get(key) === request) { cache.delete(key); }
          throw error;
        });
      cache.set(key, request);
    }
    return cache.get(key);
  }

  function active(iframe, state) {
    return frames.get(iframe) === state;
  }

  function unregister(iframe) {
    const state = frames.get(iframe);
    if (!state) { return; }
    frames.delete(iframe);
    clearTimeout(state.timer);
    visibilityObserver?.unobserve(iframe);
    iframe.removeEventListener('load', state.onLoad);
    if (state.port) {
      state.port.onmessage = null;
      state.port.close();
    }
    state.pending.length = 0;
  }

  function fail(iframe, phase, error) {
    const state = frames.get(iframe);
    if (!state) { return; }
    unregister(iframe);
    const diagnostic = {
      type: 'preview-error', frameId: state.frameId, phase, message: error?.message ?? String(error),
    };
    if (state.onError) {
      state.onError(diagnostic);
    } else {
      // eslint-disable-next-line no-console -- Fallback when no error callback is provided.
      console.error(diagnostic);
    }
  }

  function send(iframe, state, message) {
    try {
      state.port.postMessage({ ...message, frameId: state.frameId });
    } catch (error) {
      fail(iframe, 'connection', error);
    }
  }

  function startDeadline(iframe, state) {
    if (state.timer || state.mounted) { return; }
    visibilityObserver?.unobserve(iframe);
    state.timer = setTimeout(() => {
      fail(iframe, 'startup', new Error('Preview did not mount within 30 seconds.'));
    }, 30_000);
  }

  function sendInit(iframe, state) {
    if (!state.init || !state.port || state.initSent) { return; }
    state.initSent = true;
    send(iframe, state, { ...state.init, type: 'preview-init' });
  }

  function prune() {
    for (const iframe of frames.keys()) {
      if (!iframe.isConnected) { unregister(iframe); }
    }
  }

  function broadcastTheme() {
    prune();
    for (const [iframe, state] of frames) {
      if (state.port) { send(iframe, state, { type: 'theme-update', scheme: forcedScheme(themeRoot) }); }
    }
  }

  function ready(event) {
    const match = [...frames].find(([iframe]) => iframe.contentWindow === event.source);
    if (!match) { return; }
    const [iframe, state] = match;
    if (!matchesFrame(event.data, state.frameId)
      || event.data.type !== 'shell-ready'
      || event.data.protocolVersion !== PROTOCOL_VERSION || state.port) { return; }

    const frameUrl = new URL(iframe.src, hostWindow.location.href);
    if (frameUrl.origin !== hostWindow.location.origin) { return; }
    const opaque = iframe.hasAttribute('sandbox') && !iframe.sandbox.contains('allow-same-origin');
    const origin = opaque ? 'null' : frameUrl.origin;
    if (event.origin !== origin) { return; }

    startDeadline(iframe, state);
    const { port1, port2 } = createChannel();
    state.port = port1;
    port1.onmessage = ({ data }) => {
      if (!active(iframe, state) || !matchesFrame(data, state.frameId)
        || !isNotification(data)) { return; }
      if (data.type === 'preview-error') {
        fail(iframe, data.phase, new Error(data.message));
      } else if (data.type === 'preview-mounted' && !state.mounted) {
        state.mounted = true;
        clearTimeout(state.timer);
        state.onMounted?.(data);
      } else if (data.type === 'preview-size') {
        iframe.style.blockSize = `${data.height}px`;
      } else if (data.type === 'preview-diagnostic') {
        state.onDiagnostic?.(data);
      }
    };
    try {
      iframe.contentWindow.postMessage({
        type: 'preview-connect', frameId: state.frameId, protocolVersion: PROTOCOL_VERSION,
      }, opaque ? '*' : origin, [port2]);
    } catch (error) {
      port2.close();
      fail(iframe, 'connection', error);
      return;
    }
    sendInit(iframe, state);
    send(iframe, state, { type: 'theme-update', scheme: forcedScheme(themeRoot) });
    state.pending.splice(0).forEach((update) => send(iframe, state, update));
  }

  hostWindow.addEventListener('message', ready);
  const observer = createObserver((records) => {
    if (records.some(({ type }) => type === 'childList')) { prune(); }
    if (records.some(({ type, target }) => type === 'attributes' && target === themeRoot)) {
      broadcastTheme();
    }
  });
  observer.observe(themeRoot, {
    attributes: true, attributeFilter: ['class'], childList: true, subtree: true,
  });

  return {
    json: (url) => cached(url, 'json'),
    text: (url) => cached(url, 'text'),
    register(iframe, options) {
      if (destroyed) { throw new Error('Playground coordinator is destroyed.'); }
      if (!options?.frameId || typeof options.frameId !== 'string'
        || frames.has(iframe)
        || [...frames.values()].some((state) => state.frameId === options.frameId)) {
        throw new Error('Each playground frame requires a unique registration and frame ID.');
      }
      const state = { ...options, pending: [], loaded: false };
      state.onLoad = () => {
        if (state.loaded) {
          fail(iframe, 'navigation', new Error('Preview document navigated. Register a new frame to restart.'));
        } else {
          state.loaded = true;
          startDeadline(iframe, state);
        }
      };
      frames.set(iframe, state);
      iframe.addEventListener('load', state.onLoad);
      if (iframe.loading === 'lazy') {
        visibilityObserver ??= createVisibilityObserver((entries) => {
          entries.forEach(({ target, isIntersecting }) => {
            const current = frames.get(target);
            if (isIntersecting && current) { startDeadline(target, current); }
          });
        });
        visibilityObserver.observe(iframe);
      } else {
        startDeadline(iframe, state);
      }
      Promise.resolve(options.initPromise ?? options.init).then((value) => {
        if (!active(iframe, state)) { return; }
        if (!isPreviewInit(value)) {
          fail(iframe, 'initialization', new Error('Invalid playground initialization payload.'));
          return;
        }
        state.init = value;
        sendInit(iframe, state);
      }, (error) => {
        if (active(iframe, state)) { fail(iframe, 'initialization', error); }
      });
      return () => {
        if (active(iframe, state)) { unregister(iframe); }
      };
    },
    update(iframe, { property, attribute, value, controlType }) {
      const state = frames.get(iframe);
      if (!state || value === undefined) { return; }
      const update = {
        type: 'prop-update', property, attribute, value: normalizedValue(value, controlType),
      };
      if (!isPropUpdate(update)) { throw new Error('Invalid playground property update.'); }
      if (state.port) {
        send(iframe, state, update);
      } else {
        state.pending.push(update);
      }
    },
    broadcastTheme,
    get size() { return frames.size; },
    destroy() {
      if (destroyed) { return; }
      destroyed = true;
      hostWindow.removeEventListener('message', ready);
      observer.disconnect();
      visibilityObserver?.disconnect();
      [...frames.keys()].forEach(unregister);
      cache.clear();
    },
  };
}
