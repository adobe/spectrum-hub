import { expect } from '@esm-bundle/chai';
import {
  getCellMedia,
  getCellText,
  toSafeHttpUrl,
} from '../../scripts/utils/cells.js';

/** Builds a single value cell. */
function makeCell(html) {
  const cell = document.createElement('div');
  cell.innerHTML = html;
  return cell;
}

describe('getCellText', () => {
  it('returns trimmed text', () => {
    expect(getCellText(makeCell('  <p>Watch this</p>  '))).to.equal('Watch this');
  });

  it('ignores visually hidden hints', () => {
    const cell = makeCell('Watch this <span class="visually-hidden">(opens in a new tab)</span>');

    expect(getCellText(cell)).to.equal('Watch this');
  });

  it('returns an empty string for a missing cell', () => {
    expect(getCellText(undefined)).to.equal('');
  });
});

describe('getCellMedia', () => {
  it('prefers a picture over a bare image', () => {
    const cell = makeCell('<img src="loose.jpg" alt=""><picture><img src="in-picture.jpg" alt=""></picture>');

    expect(getCellMedia(cell).tagName).to.equal('PICTURE');
  });

  it('returns a bare image when there is no picture', () => {
    const cell = makeCell('<img src="loose.jpg" alt="">');

    expect(getCellMedia(cell).tagName).to.equal('IMG');
  });

  it('returns null when the cell has no media', () => {
    expect(getCellMedia(makeCell('<p>Text</p>')) === null).to.equal(true);
  });

  it('returns null for a missing cell', () => {
    expect(getCellMedia(undefined) === null).to.equal(true);
  });
});

describe('toSafeHttpUrl', () => {
  it('returns an absolute http(s) URL unchanged', () => {
    expect(toSafeHttpUrl('https://example.com/video')).to.equal('https://example.com/video');
  });

  it('resolves a relative URL against the current page', () => {
    expect(toSafeHttpUrl('/video')).to.equal(`${window.location.origin}/video`);
  });

  it('rejects a non-http protocol', () => {
    // Built from parts so the linter does not read it as a script URL literal.
    expect(toSafeHttpUrl(`java${'script'}:alert(1)`)).to.equal('');
  });

  it('rejects a data URL', () => {
    expect(toSafeHttpUrl('data:text/html,<p>hi</p>')).to.equal('');
  });

  it('returns an empty string for a missing value', () => {
    expect(toSafeHttpUrl('')).to.equal('');
  });
});
