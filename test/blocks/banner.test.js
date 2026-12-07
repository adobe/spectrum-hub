import { expect } from '@esm-bundle/chai';
import init from '../../blocks/banner/banner.js';

function makeEl(html) {
  const el = document.createElement('div');
  el.innerHTML = html;
  return el;
}

const WITH_BUTTON = `
  <div>
    <p>New release available.</p>
    <p><a href="/whats-new" class="btn primary">Learn more</a></p>
  </div>
`;

const TEXT_ONLY = `
  <div>
    <p>Just an announcement, no link.</p>
  </div>
`;

const WITH_ICON = `
  <div>
    <div>
      <p><span class="icon icon-info"><svg></svg></span>New release available.</p>
    </div>
  </div>
`;

describe('banner block', () => {
  // Stylesheets stay loaded for the page lifetime, like the loader's cache.
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('does nothing when there is no button link', async () => {
    const stylesheet = document.head.querySelector('link[href$="/deps/se/buttons.css"]');
    const el = makeEl(TEXT_ONLY);
    await init(el);
    expect(el.querySelector('.se-button')).to.be.null;
    expect(document.head.querySelector('link[href$="/deps/se/buttons.css"]')).to.equal(stylesheet);
  });

  it('adds se-button and size-m to the button link\'s wrapping div', async () => {
    const el = makeEl(WITH_BUTTON);
    await init(el);
    const wrapper = el.querySelector('a.btn').closest('div');
    expect(wrapper.classList.contains('se-button')).to.be.true;
    expect(wrapper.classList.contains('size-m')).to.be.true;
  });

  it('leaves the button link\'s own classes untouched', async () => {
    const el = makeEl(WITH_BUTTON);
    await init(el);
    const link = el.querySelector('a.btn');
    expect(link.classList.contains('primary')).to.be.true;
  });

  it('loads one shared button stylesheet across banner instances', async () => {
    await init(makeEl(WITH_BUTTON));
    const stylesheet = document.head.querySelector('link[href$="/deps/se/buttons.css"]');
    expect(stylesheet).to.not.be.null;

    await init(makeEl(WITH_BUTTON));

    expect(document.head.querySelectorAll('link[href$="/deps/se/buttons.css"]')).to.have.lengthOf(1);
    expect(document.head.querySelector('link[href$="/deps/se/buttons.css"]')).to.equal(stylesheet);
  });

  it('hides decorative icons from assistive technology', async () => {
    const el = makeEl(WITH_ICON);
    await init(el);
    expect(el.querySelector('.icon').getAttribute('aria-hidden')).to.equal('true');
  });
});
