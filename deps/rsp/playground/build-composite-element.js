const EXTERNAL_COMPONENTS = Object.freeze({
  ImageIllustration: {
    specifier: '@react-spectrum/s2/illustrations/gradient/generic1/Image',
    exportName: 'default',
  },
});

export function resolveExternalComponent(tagName) {
  return EXTERNAL_COMPONENTS[tagName] ?? null;
}

export function parseRspAttributeValue(value) {
  if (value === '') { return true; }
  const numericExpression = value.match(/^\{(-?(?:\d+(?:\.\d+)?|\.\d+))\}$/);
  return numericExpression ? Number(numericExpression[1]) : value;
}

// So the caller knows which @react-spectrum/s2 sub-component exports to
// request from esm.sh (which tree-shakes to exactly what's asked for).
export function collectFragmentTagNames(root) {
  const tags = [];
  const seen = new Set();
  (function walk(node) {
    if (!seen.has(node.tagName)) {
      seen.add(node.tagName);
      tags.push(node.tagName);
    }
    [...node.children].forEach(walk);
  }(root));
  return tags;
}
