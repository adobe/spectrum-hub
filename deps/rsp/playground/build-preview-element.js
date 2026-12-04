import { parseRspAttributeValue } from './build-composite-element.js';

const NATIVE_TAGS = new Set([
  'div', 'span', 'p', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'br', 'img', 'button',
]);

export const isNativePreviewTag = (tag) => NATIVE_TAGS.has(tag);

export function parsePreviewFragment(markup, ownerDocument = document) {
  if (!markup?.trim()) { return null; }
  const Parser = ownerDocument.defaultView?.DOMParser ?? DOMParser;
  const parsed = new Parser().parseFromString(markup.trim(), 'application/xml');
  if (parsed.querySelector('parsererror')) { throw new Error('Invalid RSP preview fragment.'); }
  return parsed.documentElement;
}

export function findPreviewTarget(root, name) {
  if (!root || root.tagName === name) { return root; }
  for (const child of root.children) {
    const target = findPreviewTarget(child, name);
    if (target) { return target; }
  }
  return null;
}

export function parsePreviewAttributeValue(value) {
  if (value === '{true}' || value === '{false}') { return value === '{true}'; }
  if ((value.startsWith('{{') || value.startsWith('{[')) && value.endsWith('}')) {
    return JSON.parse(value.slice(1, -1));
  }
  return parseRspAttributeValue(value);
}

export function previewProps(node) {
  return Object.fromEntries([...node.attributes].map(({ name, value }) => (
    [name, parsePreviewAttributeValue(value)]
  )));
}

export function buildPreviewChildren(node, renderElement) {
  return [...node.childNodes]
    .filter((child) => child.nodeType === 1 || (child.nodeType === 3
      && (child.textContent.trim() || !child.textContent.includes('\n'))))
    .map((child) => (child.nodeType === 1
      ? renderElement(child)
      : child.textContent));
}

export function buildPreviewElement(node, components, createElement, target, targetProps) {
  const native = isNativePreviewTag(node.tagName);
  const Component = native ? node.tagName : components[node.tagName];
  if (!native && !Object.hasOwn(components, node.tagName)) {
    throw new Error(`Unknown RSP snippet component: ${node.tagName}`);
  }
  const props = node === target ? { ...targetProps } : previewProps(node);
  if (native && Object.hasOwn(props, 'class')) {
    props.className = props.class;
    delete props.class;
  }
  if (node === target && Object.hasOwn(props, 'children')) {
    return createElement(Component, props);
  }
  const children = buildPreviewChildren(node, (child) => (
    buildPreviewElement(child, components, createElement, target, targetProps)
  ));
  return createElement(Component, props, ...children);
}
