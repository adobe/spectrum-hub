import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as composite from '../../deps/rsp/playground/build-composite-element.js';

const { collectFragmentTagNames, parseRspAttributeValue } = composite;

// Plain object matching the shape of a real parsed DOM Element (tagName,
// attributes, children, textContent) — a real Element satisfies this
// directly. Constructed by hand so this suite can run under node:test.
function makeNode(tagName, attrs = {}, children = [], text = '') {
  return {
    tagName,
    attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
    children,
    textContent: text,
  };
}

describe('collectFragmentTagNames', () => {
  it('resolves the public module for an illustration component', () => {
    assert.equal(typeof composite.resolveExternalComponent, 'function');
    assert.deepEqual(composite.resolveExternalComponent('ImageIllustration'), {
      specifier: '@react-spectrum/s2/illustrations/gradient/generic1/Image',
      exportName: 'default',
    });
  });

  it('collects the root tag and every descendant tag', () => {
    const tree = makeNode('Tabs', {}, [
      makeNode('TabList', {}, [
        makeNode('Tab', { id: 'a' }, [], 'A'),
        makeNode('Tab', { id: 'b' }, [], 'B'),
      ]),
      makeNode('TabPanel', { id: 'a' }, [], 'Panel A'),
    ]);
    assert.deepEqual(collectFragmentTagNames(tree).sort(), ['Tab', 'TabList', 'TabPanel', 'Tabs'].sort());
  });

  it('dedupes a tag that appears more than once', () => {
    const tree = makeNode('ButtonGroup', {}, [
      makeNode('Button', {}, [], 'Cancel'),
      makeNode('Button', {}, [], 'Save'),
    ]);
    assert.deepEqual(collectFragmentTagNames(tree), ['ButtonGroup', 'Button']);
  });

  it('returns just the root tag for a leaf node with no children', () => {
    assert.deepEqual(collectFragmentTagNames(makeNode('Badge', {}, [], 'New')), ['Badge']);
  });
});

describe('parseRspAttributeValue', () => {
  it('renders a bare boolean attribute (empty string value) as `true`', () => {
    assert.equal(parseRspAttributeValue(''), true);
  });

  it('parses explicit numeric JSX expressions as numbers', () => {
    assert.equal(parseRspAttributeValue('{24}'), 24);
  });

  it('leaves numeric-looking string attributes as strings', () => {
    assert.equal(parseRspAttributeValue('24'), '24');
  });
});
