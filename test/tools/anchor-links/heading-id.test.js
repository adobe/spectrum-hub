import { expect } from '@esm-bundle/chai';

import toHeadingId, { normalizeHeadingText } from '../../../tools/anchor-links/heading-id.js';

describe('normalizeHeadingText', () => {
  it('removes size modifiers throughout heading text', () => {
    expect(normalizeHeadingText(':size-s: Android :size-l: component options'))
      .to.equal('Android component options');
  });

  it('preserves size-like words that are not modifiers', () => {
    expect(normalizeHeadingText('Sizeable content')).to.equal('Sizeable content');
  });
});

describe('toHeadingId', () => {
  it('removes a leading size modifier', () => {
    expect(toHeadingId(':size-xl: Overview')).to.equal('overview');
  });

  it('removes a trailing size modifier', () => {
    expect(toHeadingId('Overview :size-m:')).to.equal('overview');
  });

  it('removes a size modifier in the middle of a heading ID', () => {
    expect(toHeadingId('Heading :size-xl: Details')).to.equal('heading-details');
  });

  it('preserves similar words that are not size modifiers', () => {
    expect(toHeadingId('Sizeable content')).to.equal('sizeable-content');
  });
});
