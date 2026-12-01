export const PROTOCOL_VERSION = 1;

const ADAPTERS = Object.freeze({
  swc: 'deps/swc/playground/swc-preview.js',
  rsp: 'deps/rsp/playground/rsp-preview.js',
});

export function adapterPath(implementation) {
  return Object.hasOwn(ADAPTERS, implementation) ? ADAPTERS[implementation] : null;
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function matchesFrame(message, frameId) {
  return record(message) && message.frameId === frameId;
}

export function isPreviewInit(message) {
  return record(message) && record(message.model)
    && typeof message.model.component === 'string' && message.model.component.length > 0
    && Boolean(adapterPath(message.model.implementation))
    && !Object.hasOwn(message, 'adapterUrl')
    && !Object.hasOwn(message.model, 'adapterUrl')
    && (message.runtime === undefined || message.runtime === null || record(message.runtime));
}

export function isPropUpdate(message) {
  const named = (value) => typeof value === 'string' && value.length > 0;
  return record(message)
    && (named(message.property) || named(message.attribute))
    && (message.property === undefined || named(message.property))
    && (message.attribute === undefined || message.attribute === null || named(message.attribute))
    && (message.value === null || typeof message.value === 'boolean'
      || typeof message.value === 'string'
      || (typeof message.value === 'number' && Number.isFinite(message.value)));
}

export function isThemeUpdate(message) {
  return record(message) && [null, 'light', 'dark'].includes(message.scheme);
}

export function isNotification(message) {
  if (!record(message)) { return false; }
  if (message.type === 'preview-mounted') { return true; }
  if (message.type === 'preview-size') {
    return Number.isSafeInteger(message.height) && message.height > 0;
  }
  if (message.type === 'preview-error') {
    return typeof message.phase === 'string' && typeof message.message === 'string';
  }
  return message.type === 'preview-diagnostic' && typeof message.message === 'string';
}
