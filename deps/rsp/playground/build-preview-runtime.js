import { collectFragmentTagNames } from './build-composite-element.js';
import { isNativePreviewTag, parsePreviewFragment } from './build-preview-element.js';
import { OVERLAY_TRIGGERS } from './overlay-triggers.js';

function bundle(source, names, subpath = '') {
  const selected = [...new Set(names)].sort();
  const supportVersion = source.dependencies?.['@react-spectrum/s2'];
  return {
    exports: selected.map((name) => ({ name, exportName: name })),
    url: `https://esm.sh/${source.packageName}@${source.packageVersion}${subpath}`
      + `?bundle&exports=${selected.join(',')}`
      + `&deps=react@${source.reactVersion},react-dom@${source.reactVersion}${
       supportVersion ? `,@react-spectrum/s2@${supportVersion}&external=@react-spectrum/s2` : ''}`,
  };
}

export function buildRspRuntime(model, manifest) {
  if (manifest?.schemaVersion !== 1) { throw new Error('Unsupported runtime manifest schema.'); }
  const s2 = manifest.sources?.s2;
  const ai = model.runtimeSource === 'ai' ? manifest.sources?.ai : null;
  for (const [name, source] of [['s2', s2], ...(model.runtimeSource === 'ai' ? [['ai', ai]] : [])]) {
    if (source?.packageName !== `@react-spectrum/${name}` || !source.exports || !source.imports
      || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(source.packageVersion)
      || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(source.reactVersion)) {
      throw new Error(`Invalid pinned runtime source: ${name}.`);
    }
  }
  if (ai && (ai.reactVersion !== s2.reactVersion
    || ai.dependencies?.['@react-spectrum/s2'] !== s2.packageVersion)) {
    throw new Error('AI, S2, and React runtime versions do not match.');
  }
  const fragment = parsePreviewFragment(model.snippetMarkup);
  const tags = fragment ? collectFragmentTagNames(fragment) : [];
  const external = s2.externalModules ?? {};
  const overlay = OVERLAY_TRIGGERS[model.component];
  const requested = new Set([
    model.componentTitle, ...tags.filter((name) => !isNativePreviewTag(name)),
    ...(overlay ? [overlay.trigger ?? overlay.queueExport, 'Button'] : []),
  ]);
  const s2Names = new Set(['Provider', 'Text', ...(ai?.supportExports ?? [])]);
  const aiGroups = new Map();
  const externalNames = [];
  for (const name of requested) {
    if (Object.hasOwn(external, name)) {
      externalNames.push(name);
    } else if (ai && Object.hasOwn(ai.exports, name)) {
      const subpath = ai.exports[name].modules[0].specifier ?? '';
      if (!aiGroups.has(subpath)) { aiGroups.set(subpath, []); }
      aiGroups.get(subpath).push(name);
      (ai.exports[name].supportExports ?? []).forEach((item) => s2Names.add(item));
    } else if (Object.hasOwn(s2.exports, name)) {
      s2Names.add(name);
    } else {
      throw new Error(`Unknown pinned RSP export: ${name}.`);
    }
  }
  if (externalNames.length) {
    s2Names.add('IllustrationContext');
    s2Names.add('createIllustration');
  }
  for (const name of s2Names) {
    if (!Object.hasOwn(s2.exports, name)) { throw new Error(`Missing S2 support export: ${name}.`); }
  }
  const s2Module = bundle(s2, [...s2Names]);
  const modules = [
    s2Module, ...[...aiGroups].map(([subpath, names]) => bundle(ai, names, subpath)),
  ];
  const styles = new Set();
  const addStyles = (source, paths) => paths.forEach((path) => {
    styles.add(`https://esm.sh/${source.packageName}@${source.packageVersion}${path}`);
  });
  addStyles(s2, [...s2Names].flatMap((name) => s2.exports[name].styles));
  for (const names of aiGroups.values()) {
    addStyles(ai, names.flatMap((name) => ai.exports[name].styles));
  }
  externalNames.forEach((name) => {
    modules.push(...external[name].modules.map((entry) => {
      const url = new URL(entry.url);
      url.searchParams.set('bundle', '');
      url.searchParams.set('external', '@react-spectrum/s2/icons/Icon.mjs');
      return { ...entry, name, url: url.href };
    }));
    addStyles(s2, external[name].styles);
  });
  const importMap = {};
  if (ai) {
    const specifiers = new Set([
      '@react-spectrum/s2', '@react-spectrum/s2/Icon',
      ...(ai.supportSpecifiers ?? []),
      ...[...aiGroups.values()].flat().flatMap((name) => ai.exports[name].supportSpecifiers ?? []),
    ]);
    specifiers.forEach((specifier) => {
      const subpath = specifier.slice('@react-spectrum/s2/'.length);
      importMap[specifier] = /^(icons|illustrations)\//.test(subpath)
        ? `https://esm.sh/@react-spectrum/s2@${s2.packageVersion}/${subpath}`
          + `?bundle&external=@react-spectrum/s2&deps=react@${s2.reactVersion},react-dom@${s2.reactVersion}`
        : s2Module.url;
    });
  }
  if (ai || externalNames.length) {
    importMap['@react-spectrum/s2/icons/Icon.mjs'] = s2Module.url;
  }
  return {
    imports: { ...s2.imports },
    modules,
    styles: [...styles].sort(),
    ...(Object.keys(importMap).length ? { importMap } : {}),
  };
}
