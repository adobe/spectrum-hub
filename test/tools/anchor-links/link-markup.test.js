import { expect } from '@esm-bundle/chai';

import createLinkMarkup from '../../../tools/anchor-links/link-markup.js';

describe('createLinkMarkup', () => {
  it('creates a navigational link and leaves icon rendering to CSS', () => {
    const markup = createLinkMarkup(
      [{ id: 'overview', title: 'Overview' }],
      'https://example.com/guide',
    );

    expect(markup).to.contain('class="generated-anchor-link"');
    expect(markup).to.contain('href="https://example.com/guide#overview"');
    expect(markup).to.contain('title="Overview"');
    expect(markup).not.to.contain('<svg');
    expect(markup).not.to.contain('<img');
    expect(markup).to.contain('>Overview');
  });
});
