import { applySwcProp } from './apply-swc-prop.js';
import { defineSwc, VERSION } from './define-swc.js';
import { attachPreviewStyles } from '../../shared/playground/preview-styles.js';
import { STATEFUL_TAGS } from '../../shared/playground/stateful-components.js';

function prepareMarkup(model, mount, ownerDocument, listeners) {
  if (!model.snippetMarkup?.trim()) {
    throw new Error(`No preview markup available for ${model.component}.`);
  }
  const template = ownerDocument.createElement('template');
  template.innerHTML = model.snippetMarkup;
  template.content.querySelectorAll('script').forEach((script) => script.remove());
  template.content.querySelectorAll('*').forEach((element) => {
    const dismiss = model.component === 'popover'
      && element.getAttribute('onclick') === "this.closest('swc-popover').open = false";
    [...element.attributes].filter(({ name }) => /^on[a-z]+$/i.test(name))
      .forEach(({ name }) => element.removeAttribute(name));
    if (dismiss) {
      const close = () => { element.closest('swc-popover').open = false; };
      element.addEventListener('click', close);
      listeners.push(() => element.removeEventListener('click', close));
    }
    const src = element.getAttribute('src');
    if (src?.startsWith('./') || src?.startsWith('../')) {
      element.setAttribute('src', new URL(src, import.meta.url).href);
    }
  });
  mount.replaceChildren(template.content);
  const root = mount.querySelector(`swc-${model.component}`) ?? mount.firstElementChild;
  if (!root) { throw new Error('Empty SWC preview fragment.'); }
  return root;
}

export async function init({
  model,
  mount,
  reportError,
  reportDiagnostic,
  define = defineSwc,
  ownerDocument = document,
  media = (query) => matchMedia(query),
}) {
  const listeners = [];
  let removeStyles;
  let observer;
  let destroyed = false;
  let scheme = null;
  let phase = 'fragment-parse';
  const preference = media('(prefers-color-scheme: dark)');

  function destroy() {
    if (destroyed) { return; }
    destroyed = true;
    observer?.disconnect();
    listeners.forEach((remove) => remove());
    removeStyles?.();
    ownerDocument.body.classList.remove('swc-theme', 'swc-theme--sizeM', 'swc-theme--dark', 'swc-theme--light');
    ownerDocument.body.style.colorScheme = '';
    mount.replaceChildren();
  }

  function updateTheme(nextScheme) {
    if (destroyed) { return; }
    scheme = nextScheme;
    const dark = scheme === 'dark' || (scheme === null && preference.matches);
    ownerDocument.body.style.colorScheme = scheme ?? '';
    ownerDocument.body.classList.toggle('swc-theme--dark', dark);
    ownerDocument.body.classList.toggle('swc-theme--light', !dark);
  }

  try {
    const root = prepareMarkup(model, mount, ownerDocument, listeners);
    phase = 'mount';
    removeStyles = attachPreviewStyles([
      `https://unpkg.com/@adobe/spectrum-wc@${VERSION}/dist/swc.css`,
      new URL('./swc-preview.css', import.meta.url).href,
    ], ownerDocument, reportError);
    const tags = [...new Set([...mount.querySelectorAll('*')]
      .map(({ localName }) => localName).filter((tag) => tag.startsWith('swc-')))];
    phase = 'runtime-import';
    const snippetState = STATEFUL_TAGS.includes(root.localName)
      ? import('./snippet-state.js') : null;
    const [state] = await Promise.all([snippetState, ...tags.map(async (tag) => {
      try {
        await define(tag.slice(4));
      } catch (error) {
        if (tag === root.localName) { throw error; }
        reportDiagnostic({ phase, message: `Could not define ${tag}: ${error.message}` });
      }
    })]);
    phase = 'mount';
    ownerDocument.body.classList.add('swc-theme', 'swc-theme--sizeM');
    for (const descriptor of model.descriptors ?? []) {
      if (Object.hasOwn(model.values ?? {}, descriptor.property)) {
        applySwcProp(root, { ...descriptor, value: model.values[descriptor.property] });
      }
    }
    const updateSnippetState = state?.createSnippetStateUpdater(root);
    if (updateSnippetState) {
      updateSnippetState();
      observer = new MutationObserver(updateSnippetState);
      observer.observe(root, { attributes: true, attributeFilter: ['type', 'status'] });
    }
    mount.querySelectorAll('[open]').forEach((element) => {
      if (element.hasAttribute('popover') && typeof element.showPopover === 'function'
        && !element.matches(':popover-open')) {
        element.showPopover();
      }
    });
    mount.querySelectorAll('[for]').forEach((element) => {
      const target = element.getAttribute('for');
      element.removeAttribute('for');
      element.setAttribute('for', target);
    });
    const followPreference = () => {
      if (scheme === null) { updateTheme(null); }
    };
    preference.addEventListener('change', followPreference);
    listeners.push(() => preference.removeEventListener('change', followPreference));
    updateTheme(null);
    return {
      update(update) { if (!destroyed) { applySwcProp(root, update); } },
      updateTheme,
      destroy,
    };
  } catch (error) {
    destroy();
    throw Object.assign(new Error(error?.message ?? String(error), { cause: error }), { phase });
  }
}
