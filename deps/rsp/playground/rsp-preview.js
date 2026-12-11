import { applyAttribute } from '../../shared/playground/apply-attribute.js';
import { isUnsetOption } from '../../shared/playground/unset-control-options.js';
import { attachPreviewStyles } from '../../shared/playground/preview-styles.js';
import {
  buildPreviewChildren, buildPreviewElement, findPreviewTarget, parsePreviewFragment, previewProps,
} from './build-preview-element.js';
import { buildIconChild, composeChildren } from './compose-preview-children.js';
import { OVERLAY_TRIGGERS, overlayShape, propsOwner, splitTriggerProps } from './overlay-triggers.js';
import { mountAttributeName, resolveRspPropKey } from './apply-rsp-prop.js';
import { resolveColorScheme } from './resolve-color-scheme.js';

function sizeMount(mount, component, orientation) {
  if (['cards', 'table'].includes(component)) {
    Object.assign(mount.style, { display: 'block', width: 'min(90vw, 400px)', height: '20rem' });
  } else if (['divider', 'select-box'].includes(component)) {
    const vertical = orientation === 'vertical';
    Object.assign(mount.style, {
      display: vertical ? 'flex' : 'block',
      alignItems: vertical ? 'stretch' : '',
      width: vertical ? '' : 'min(90vw, 400px)',
      height: vertical && component === 'divider' ? '10rem' : '',
    });
    mount.toggleAttribute('data-vertical-divider', vertical && component === 'divider');
  }
}

export async function init({
  model,
  runtime,
  mount,
  reportError,
  reportDiagnostic,
  loadModule = (url) => import(url),
  ownerDocument = document,
  media = (query) => matchMedia(query),
}) {
  let importMap;
  let root;
  let removeStyles;
  let scheme = null;
  let destroyed = false;
  let followPreference;
  let phase = 'fragment-parse';
  const mirrored = new Set();
  const preference = media('(prefers-color-scheme: dark)');

  function destroy() {
    if (destroyed) { return; }
    destroyed = true;
    if (followPreference) { preference.removeEventListener('change', followPreference); }
    removeStyles?.();
    importMap?.remove();
    mirrored.forEach((name) => mount.removeAttribute(name));
    mount.removeAttribute('data-vertical-divider');
    mount.removeAttribute('style');
    ownerDocument.body.style.colorScheme = '';
    try {
      root?.unmount();
    } finally {
      mount.replaceChildren();
    }
  }

  try {
    const fragment = parsePreviewFragment(model.snippetMarkup, ownerDocument);
    const target = findPreviewTarget(fragment, model.componentTitle);
    if (fragment && !target) { throw new Error(`Fragment does not contain ${model.componentTitle}.`); }
    const currentProps = target ? previewProps(target) : {};
    phase = 'runtime-import';
    if (!runtime?.imports?.react || !runtime.imports.reactDom
      || !Array.isArray(runtime.modules) || !Array.isArray(runtime.styles)) {
      throw new Error('A prepared pinned RSP runtime is required.');
    }
    if (runtime.importMap) {
      importMap = ownerDocument.createElement('script');
      importMap.type = 'importmap';
      importMap.textContent = JSON.stringify({ imports: runtime.importMap });
      ownerDocument.head.append(importMap);
    }
    const [react, reactDom, loaded] = await Promise.all([
      loadModule(runtime.imports.react),
      loadModule(runtime.imports.reactDom),
      Promise.all(runtime.modules.map(async (descriptor) => {
        const module = await loadModule(descriptor.url);
        return (descriptor.exports ?? [descriptor]).map(({ name, exportName }) => {
          if (!Object.hasOwn(module, exportName)) { throw new Error(`Missing runtime export: ${exportName}.`); }
          return [name, module[exportName]];
        });
      })),
    ]);
    const components = Object.fromEntries(loaded.flat());
    if (!components[model.componentTitle] || !components.Provider) {
      throw new Error(`Missing RSP component or provider: ${model.componentTitle}.`);
    }
    phase = 'mount';
    const { createElement, Fragment } = react;
    Object.entries(model.values ?? {}).forEach(([property, value]) => {
      const key = resolveRspPropKey(property, model.hasRealLabelProp);
      if (isUnsetOption(value)) {
        delete currentProps[key];
      } else {
        currentProps[key] = value;
      }
    });
    if (target && !target.children.length && currentProps.children === undefined) {
      currentProps.children = target.textContent;
    }
    let textChild = currentProps.children ?? (target?.children.length
      ? createElement(Fragment, { key: 'text' }, ...buildPreviewChildren(target, (child) => buildPreviewElement(child, components, createElement)))
      : null);
    let iconChild = Object.hasOwn(currentProps, 'icon')
      ? buildIconChild(createElement, currentProps.icon) : null;
    delete currentProps.icon;
    const labeledChildren = () => composeChildren(
      iconChild,
      iconChild && typeof textChild === 'string'
        ? createElement(components.Text, { key: 'text' }, textChild) : textChild,
    );
    if (iconChild) { currentProps.children = labeledChildren(); }
    const overlay = OVERLAY_TRIGGERS[model.component];
    const shape = overlayShape(model.component);
    const propsOnTrigger = Boolean(propsOwner(model.component));
    root = reactDom.createRoot(mount, {
      onUncaughtError: (error) => reportError('render', error),
      onRecoverableError: (error) => reportDiagnostic({ phase: 'render', message: error.message }),
    });
    removeStyles = attachPreviewStyles(runtime.styles, ownerDocument, reportError);

    function mirror(property, value) {
      const name = mountAttributeName(property);
      if (!name) { return; }
      mirrored.add(name);
      applyAttribute(mount, name, value);
    }

    function render() {
      const colorScheme = resolveColorScheme(scheme, preference.matches);
      const { own, trigger } = propsOnTrigger
        ? splitTriggerProps(currentProps) : { own: currentProps, trigger: {} };
      const inner = fragment
        ? buildPreviewElement(fragment, components, createElement, target, own)
        : createElement(components[model.componentTitle], own);
      let element = inner;
      if (shape === 'wrap') {
        if (!components[overlay.trigger] || !components.Button) { throw new Error('Missing overlay trigger exports.'); }
        element = createElement(
          components[overlay.trigger],
          trigger,
          createElement(components.Button, {}, overlay.triggerLabel),
          inner,
        );
      } else if (shape === 'sibling') {
        if (!components[overlay.queueExport] || !components.Button) { throw new Error('Missing toast queue exports.'); }
        element = createElement(
          Fragment,
          {},
          createElement(components.Button, {
            onPress: () => components[overlay.queueExport].info(overlay.toastMessage),
            variant: 'accent',
          }, overlay.triggerLabel),
          inner,
        );
      }
      root.render(createElement(components.Provider, {
        key: `${colorScheme}-${currentProps.staticColor ?? 'none'}-${currentProps.variant ?? 'none'}`,
        colorScheme,
        background: 'base',
      }, element));
    }

    function updateTheme(nextScheme) {
      if (destroyed) { return; }
      scheme = nextScheme;
      ownerDocument.body.style.colorScheme = scheme ?? '';
      render();
    }

    followPreference = () => {
      if (scheme === null) { render(); }
    };
    preference.addEventListener('change', followPreference);
    // TODO: Before publishing Chat/Thread previews, add component-specific mount sizing.
    // The centered flex layout collapses their virtualized grids to zero width.
    // Keep standalone controls such as AIButton centered; do not restore an AI-wide override.
    sizeMount(mount, model.component, currentProps.orientation);
    if (currentProps.staticColor !== undefined) { mirror('staticColor', currentProps.staticColor); }
    render();
    if (runtime.diagnostic) { reportDiagnostic(runtime.diagnostic); }
    return {
      update({ property, value }) {
        if (destroyed) { return; }
        const key = resolveRspPropKey(property, model.hasRealLabelProp);
        if (property === 'icon' || key === 'children') {
          if (property === 'icon') { iconChild = buildIconChild(createElement, value); } else {
            textChild = value;
          }
          currentProps.children = labeledChildren();
        } else {
          if (isUnsetOption(value)) {
            delete currentProps[key];
          } else {
            currentProps[key] = value;
          }
          mirror(key, isUnsetOption(value) ? null : value);
        }
        if (property === 'orientation') { sizeMount(mount, model.component, value); }
        render();
      },
      updateTheme,
      destroy,
    };
  } catch (error) {
    destroy();
    throw Object.assign(new Error(error?.message ?? String(error), { cause: error }), { phase });
  }
}
