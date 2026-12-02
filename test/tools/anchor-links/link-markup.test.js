import { expect } from '@esm-bundle/chai';
import { emulateMedia, sendKeys } from '@web/test-runner-commands';

import createLinkMarkup from '../../../tools/anchor-links/link-markup.js';

describe('createLinkMarkup', () => {
  it('creates a navigational link and leaves icon rendering to CSS', () => {
    const markup = createLinkMarkup(
      [{ id: 'overview', title: 'Overview link', headingTag: 'H2' }],
    );

    const container = document.createElement('div');
    container.innerHTML = markup;
    const heading = container.querySelector('h2');
    expect(heading).not.to.be.null;
    expect(heading.querySelector('a').textContent).to.equal('Overview link');
    expect(heading.querySelector('a').getAttribute('href')).to.equal('#overview');
    expect(markup).to.contain('title="Overview link"');
    expect(markup).not.to.contain('<svg');
    expect(markup).not.to.contain('<img');
  });

  it('uses the source level for each selected heading', () => {
    const markup = createLinkMarkup([
      { id: 'one', title: 'First link', headingTag: 'H1' },
      { id: 'two', title: 'Second link', headingTag: 'H6' },
    ]);
    const container = document.createElement('div');
    container.innerHTML = markup;
    expect([...container.children].map((heading) => heading.tagName)).to.deep.equal(['H1', 'H6']);
  });
});

describe('heading link styles', () => {
  let stylesheet;
  let fixture;
  let hadSpectrumClass;

  before(async () => {
    hadSpectrumClass = document.documentElement.classList.contains('spectrum-edge');
    document.documentElement.classList.add('spectrum-edge');
    stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = '/styles/styles.css';
    await new Promise((resolve, reject) => {
      stylesheet.onload = resolve;
      stylesheet.onerror = reject;
      document.head.append(stylesheet);
    });
  });

  after(() => {
    stylesheet.remove();
    if (!hadSpectrumClass) { document.documentElement.classList.remove('spectrum-edge'); }
  });

  afterEach(async () => {
    fixture.remove();
    await emulateMedia({ reducedMotion: 'no-preference' });
  });

  it('applies the icon to links at every heading level, but not paragraph links', () => {
    fixture = document.createElement('div');
    const headings = [1, 2, 3, 4, 5, 6]
      .map((level) => `<h${level}><a href="#target">Heading link</a></h${level}>`)
      .join('');
    fixture.innerHTML = `${headings}<p><a href="#target">Text link</a></p>`;
    document.body.append(fixture);

    const paragraphLink = fixture.querySelector('p a');
    fixture.querySelectorAll('h1 a, h2 a, h3 a, h4 a, h5 a, h6 a').forEach((headingLink) => {
      expect(getComputedStyle(headingLink, '::after').maskImage)
        .to.contain('/img/icons/s2-icon-link-20-n.svg');
      expect(getComputedStyle(headingLink).color)
        .to.equal(getComputedStyle(headingLink.parentElement).color);
    });
    expect(getComputedStyle(paragraphLink, '::after').content).to.equal('none');
  });

  it('reveals the icon when a heading link receives keyboard focus', async () => {
    await emulateMedia({ reducedMotion: 'reduce' });
    fixture = document.createElement('div');
    fixture.innerHTML = '<button type="button">Before heading</button><h2><a href="#target">Heading link</a></h2>';
    document.body.append(fixture);
    const headingLink = fixture.querySelector('a');

    fixture.querySelector('button').focus();
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement).to.equal(headingLink);
    expect(headingLink.matches(':focus-visible')).to.be.true;
    expect(getComputedStyle(headingLink, '::after').opacity).to.equal('1');
  });
});
