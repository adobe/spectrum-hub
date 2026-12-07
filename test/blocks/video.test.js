import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setConfig } from '../../scripts/ak.js';
import init, { getAdobeVideoId, getVideoSource, getYoutubeId } from '../../blocks/video/video.js';
import initHero from '../../blocks/hero/hero.js';

const VIDEO_ID = 'dQw4w9WgXcQ';
const WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;
// 1x1 transparent GIF, so fixture posters never hit the network.
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

let sandbox;
let logStub;

beforeEach(() => {
  sandbox = sinon.createSandbox();
  logStub = sandbox.stub();
  setConfig({ log: logStub });
  // Default: no oEmbed data, so the block keeps its fallback label and poster.
  sandbox.stub(window, 'fetch').resolves({ ok: false, json: async () => ({}) });
  // Detached unit fixtures simulate visibility through the shared observer's callback.
  sandbox.stub(IntersectionObserver.prototype, 'observe').callsFake((target) => {
    target.callback(target);
  });
});

afterEach(() => {
  sandbox.restore();
});

/**
 * Builds the DOM the link auto-block produces: an anchor carrying the block
 * class, alone in a paragraph, inside a section.
 */
function makeLink(href, text = href) {
  const section = document.createElement('div');
  section.className = 'section';
  section.innerHTML = `<p><a class="video auto-block" href="${href}">${text}</a></p>`;
  return { section, link: section.querySelector('a') };
}

describe('getYoutubeId', () => {
  it('reads the id from a watch URL', () => {
    expect(getYoutubeId(`https://www.youtube.com/watch?v=${VIDEO_ID}`)).to.equal(VIDEO_ID);
  });

  it('reads the id from a watch URL with extra params', () => {
    expect(getYoutubeId(`https://www.youtube.com/watch?list=abc&v=${VIDEO_ID}&t=30`)).to.equal(VIDEO_ID);
  });

  it('reads the id from a youtu.be URL', () => {
    expect(getYoutubeId(`https://youtu.be/${VIDEO_ID}`)).to.equal(VIDEO_ID);
  });

  it('reads the id from an embed URL', () => {
    expect(getYoutubeId(`https://www.youtube.com/embed/${VIDEO_ID}`)).to.equal(VIDEO_ID);
  });

  it('reads the id from a shorts URL', () => {
    expect(getYoutubeId(`https://www.youtube.com/shorts/${VIDEO_ID}`)).to.equal(VIDEO_ID);
  });

  it('reads the id from a live URL', () => {
    expect(getYoutubeId(`https://www.youtube.com/live/${VIDEO_ID}`)).to.equal(VIDEO_ID);
  });

  it('reads the id from a nocookie embed URL', () => {
    expect(getYoutubeId(`https://www.youtube-nocookie.com/embed/${VIDEO_ID}`)).to.equal(VIDEO_ID);
  });

  it('reads the id from a mobile URL', () => {
    expect(getYoutubeId(`https://m.youtube.com/watch?v=${VIDEO_ID}`)).to.equal(VIDEO_ID);
  });

  it('rejects a URL on another host', () => {
    expect(getYoutubeId(`https://notyoutube.com/watch?v=${VIDEO_ID}`)).to.equal('');
  });

  it('rejects a host that merely ends in youtube.com', () => {
    expect(getYoutubeId(`https://evil-youtube.com/watch?v=${VIDEO_ID}`)).to.equal('');
  });

  it('rejects an id of the wrong length', () => {
    expect(getYoutubeId('https://www.youtube.com/watch?v=tooshort')).to.equal('');
  });

  it('rejects a YouTube URL with no id', () => {
    expect(getYoutubeId('https://www.youtube.com/')).to.equal('');
  });

  it('rejects an unparseable URL', () => {
    expect(getYoutubeId('not a url')).to.equal('');
  });

  it('rejects an empty value', () => {
    expect(getYoutubeId('')).to.equal('');
  });
});

describe('video block, link authored', () => {
  it('replaces the anchor with a video container', async () => {
    const { section, link } = makeLink(WATCH_URL);

    await init(link);

    const video = section.querySelector('.video');
    expect(video.tagName).to.equal('DIV');
    expect(section.contains(link)).to.equal(false);
  });

  it('keeps the classes the auto-block put on the anchor', async () => {
    const { section, link } = makeLink(WATCH_URL);

    await init(link);

    expect(section.querySelector('.video').classList.contains('auto-block')).to.equal(true);
  });

  it('replaces the paragraph that held only the anchor', async () => {
    const { section, link } = makeLink(WATCH_URL);

    await init(link);

    expect(section.querySelector('.video').parentElement === section).to.equal(true);
    expect(section.firstElementChild.classList.contains('video')).to.equal(true);
  });

  it('replaces a paragraph that wraps the anchor across several lines', async () => {
    const section = document.createElement('div');
    section.className = 'section';
    section.innerHTML = `
      <p>
        <a class="video auto-block" href="${WATCH_URL}">
          Getting started with Author Kit
        </a>
      </p>
    `;

    await init(section.querySelector('a'));

    expect(section.querySelector('.video').parentElement === section).to.equal(true);
  });

  it('keeps a paragraph that holds more than the anchor', async () => {
    const { section, link } = makeLink(WATCH_URL);
    link.parentElement.append(' and more text');

    await init(link);

    const paragraph = section.querySelector('p');
    expect(paragraph.querySelector('.video') === null).to.equal(false);
  });

  it('builds a play button instead of an iframe', async () => {
    const { section, link } = makeLink(WATCH_URL);

    await init(link);

    const button = section.querySelector('button.video-poster');
    expect(button.type).to.equal('button');
    expect(section.querySelector('iframe') === null).to.equal(true);
  });

  it('shows the maxres poster from the YouTube image CDN', async () => {
    const { section, link } = makeLink(WATCH_URL);

    await init(link);

    const img = section.querySelector('.video-poster img');
    expect(img.getAttribute('src')).to.equal(`https://img.youtube.com/vi/${VIDEO_ID}/maxresdefault.jpg`);
    expect(img.getAttribute('alt')).to.equal('');
  });

  it('names the play button from custom link text', async () => {
    const { section, link } = makeLink(WATCH_URL, 'Getting started with Author Kit');

    await init(link);

    const button = section.querySelector('.video-poster');
    expect(button.getAttribute('aria-label')).to.equal('Play video: Getting started with Author Kit');
  });

  it('falls back to the video id when the link text is the raw URL', async () => {
    const { section, link } = makeLink(WATCH_URL);

    await init(link);

    expect(section.querySelector('.video-poster').getAttribute('aria-label')).to.equal(`Play video ${VIDEO_ID}`);
  });

  it('builds a native player from an auto-blocked MP4 link', async () => {
    const { section, link } = makeLink('/media/beta/media_abc123.mp4', 'React Aria sizzle reel');

    await init(link);

    expect(section.querySelector('.video-stage video') === null).to.equal(false);
    expect(section.querySelector('.video-control').getAttribute('aria-label'))
      .to.equal('Play React Aria sizzle reel');
  });

  it('leaves the link in the page when it holds no playable video', async () => {
    const { section, link } = makeLink('https://www.youtube.com/@adobe', 'Adobe on YouTube');

    await init(link);

    expect(section.contains(link)).to.equal(true);
    expect(section.textContent.trim()).to.equal('Adobe on YouTube');
    expect(logStub.called).to.equal(true);
  });

  it('strips the block classes so an unplayable link reads as an ordinary link', async () => {
    const { link } = makeLink('https://www.youtube.com/@adobe', 'Adobe on YouTube');

    await init(link);

    expect(link.classList.contains('video')).to.equal(false);
    expect(link.classList.contains('auto-block')).to.equal(false);
  });

  it('clears the block name the loader set on an unplayable link', async () => {
    const { link } = makeLink('https://www.youtube.com/@adobe', 'Adobe on YouTube');
    link.dataset.blockName = 'video';

    await init(link);

    expect(link.dataset.blockName === undefined).to.equal(true);
  });

  it('leaves a playlist link alone rather than deleting it', async () => {
    const { section, link } = makeLink('https://www.youtube.com/playlist?list=PL123', 'Our playlist');

    await init(link);

    expect(section.contains(link)).to.equal(true);
  });
});

/**
 * Builds the DOM an authored block produces: one row, one cell, holding the
 * media link and anything the author put after it.
 */
function makeBlock(cellHtml, ...classes) {
  const wrapper = document.createElement('div');
  wrapper.className = 'block-content';
  const block = document.createElement('div');
  block.classList.add('video', ...classes);
  const row = document.createElement('div');
  const cell = document.createElement('div');
  cell.innerHTML = cellHtml;
  row.append(cell);
  block.append(row);
  wrapper.append(block);
  return { wrapper, block };
}

describe('video block, positional authoring', () => {
  it('builds the facade inside the authored block', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);

    await init(block);

    expect(block.querySelector('button.video-poster') === null).to.equal(false);
    expect(block.classList.contains('video')).to.equal(true);
  });

  it('accepts a plain-text URL with no link', async () => {
    const { block } = makeBlock(`<p>${WATCH_URL}</p>`);

    await init(block);

    expect(block.querySelector('.video-poster') === null).to.equal(false);
  });

  it('ignores visually hidden hints after a plain-text URL', async () => {
    const { block } = makeBlock(`<p>${WATCH_URL}<span class="visually-hidden"> (opens in a new tab)</span></p>`);

    await init(block);

    expect(block.querySelector('.video-poster') === null).to.equal(false);
  });

  it('rejects a plain-text provider URL with a non-HTTP protocol', async () => {
    const { wrapper, block } = makeBlock(`<p>ftp://www.youtube.com/watch?v=${VIDEO_ID}</p>`);

    await init(block);

    expect(wrapper.contains(block)).to.equal(false);
    expect(logStub.called).to.equal(true);
  });

  it('names the play button from custom link text', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">Author Kit basics</a></p>`);

    await init(block);

    expect(block.querySelector('.video-poster').getAttribute('aria-label'))
      .to.equal('Play video: Author Kit basics');
  });

  it('prefers an authored poster image over the provider thumbnail', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}"><picture><img src="${PIXEL}" alt=""></picture></a></p>`);

    await init(block);

    const media = block.querySelector('.video-media');
    expect(media.querySelector('picture') === null).to.equal(false);
    expect(media.querySelector('img').getAttribute('src')).to.equal(PIXEL);
  });

  it('removes the block and its empty wrapper when the URL is unplayable', async () => {
    const { wrapper, block } = makeBlock('<p><a href="https://example.com/clip">Clip</a></p>');
    document.body.append(wrapper);

    await init(block);

    expect(wrapper.isConnected).to.equal(false);
    expect(logStub.called).to.equal(true);
  });
});

describe('video block, play control', () => {
  it('replaces the poster with a privacy-enhanced iframe', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);
    await init(block);

    block.querySelector('.video-poster').click();

    const iframe = block.querySelector('.video-player iframe');
    const src = new URL(iframe.src);
    expect(src.origin).to.equal('https://www.youtube-nocookie.com');
    expect(src.pathname).to.equal(`/embed/${VIDEO_ID}`);
    expect(block.querySelector('.video-poster') === null).to.equal(true);
  });

  it('autoplays, since the viewer already asked for the video', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);
    await init(block);

    block.querySelector('.video-poster').click();

    const src = new URL(block.querySelector('iframe').src);
    expect(src.searchParams.get('autoplay')).to.equal('1');
    expect(src.searchParams.get('rel')).to.equal('0');
    expect(src.searchParams.get('cc_load_policy')).to.equal('1');
  });

  it('titles the iframe from the authored link text', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">Author Kit basics</a></p>`);
    await init(block);

    block.querySelector('.video-poster').click();

    expect(block.querySelector('iframe').title).to.equal('Author Kit basics');
  });

  it('allows fullscreen and the controls the player needs', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);
    await init(block);

    block.querySelector('.video-poster').click();

    expect(block.querySelector('iframe').getAttribute('allow')).to.contain('fullscreen');
  });

  it('announces the player load to screen readers', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);
    await init(block);
    expect(block.querySelector('[role="status"]').textContent).to.equal('');

    block.querySelector('.video-poster').click();

    expect(block.querySelector('[role="status"]').textContent).to.equal('Video player loaded');
  });
});

describe('video block, poster fallback', () => {
  const hqUrl = `https://img.youtube.com/vi/${VIDEO_ID}/hqdefault.jpg`;

  async function buildPoster() {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);
    await init(block);
    return block.querySelector('.video-media img');
  }

  it('falls back to hqdefault when maxres fails to load', async () => {
    const img = await buildPoster();

    img.dispatchEvent(new Event('error'));

    expect(img.getAttribute('src')).to.equal(hqUrl);
  });

  it('falls back to hqdefault when maxres loads as a tiny placeholder', async () => {
    const img = await buildPoster();
    Object.defineProperty(img, 'naturalWidth', { value: 120, configurable: true });

    img.dispatchEvent(new Event('load'));

    expect(img.getAttribute('src')).to.equal(hqUrl);
  });

  it('keeps a full-size maxres poster', async () => {
    const img = await buildPoster();
    Object.defineProperty(img, 'naturalWidth', { value: 1280, configurable: true });

    img.dispatchEvent(new Event('load'));

    expect(img.getAttribute('src')).to.equal(`https://img.youtube.com/vi/${VIDEO_ID}/maxresdefault.jpg`);
  });

  it('falls back only once', async () => {
    const img = await buildPoster();

    img.dispatchEvent(new Event('error'));
    img.dispatchEvent(new Event('error'));

    expect(img.getAttribute('src')).to.equal(hqUrl);
  });

  it('never rewrites an authored poster', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}"><img src="${PIXEL}" alt=""></a></p>`);
    await init(block);
    const img = block.querySelector('.video-media img');

    img.dispatchEvent(new Event('error'));

    expect(img.getAttribute('src')).to.equal(PIXEL);
  });
});

/** Drains pending microtasks so a fire-and-forget fetch chain has settled. */
const flush = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('video block, oEmbed title', () => {
  function stubOembed(payload) {
    window.fetch.resolves({ ok: true, json: async () => payload });
  }

  it('renames the play button with the real video title', async () => {
    stubOembed({ title: 'Getting started with Author Kit' });
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);

    await init(block);
    await flush();

    expect(block.querySelector('.video-poster').getAttribute('aria-label'))
      .to.equal('Play video: Getting started with Author Kit');
  });

  it('requests the title from the YouTube oEmbed endpoint', async () => {
    stubOembed({ title: 'Anything' });
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);

    await init(block);
    await flush();

    const requested = new URL(window.fetch.firstCall.args[0]);
    expect(requested.origin + requested.pathname).to.equal('https://www.youtube.com/oembed');
    expect(requested.searchParams.get('url')).to.equal(`https://www.youtube.com/watch?v=${VIDEO_ID}`);
  });

  it('collapses whitespace in the title', async () => {
    stubOembed({ title: '  Author   Kit\nbasics  ' });
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);

    await init(block);
    await flush();

    expect(block.querySelector('.video-poster').getAttribute('aria-label'))
      .to.equal('Play video: Author Kit basics');
  });

  it('keeps the fallback label when the request fails', async () => {
    window.fetch.rejects(new Error('offline'));
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);

    await init(block);
    await flush();

    expect(block.querySelector('.video-poster').getAttribute('aria-label')).to.equal(`Play video ${VIDEO_ID}`);
  });

  it('keeps the fallback label when the payload has no title', async () => {
    stubOembed({});
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);

    await init(block);
    await flush();

    expect(block.querySelector('.video-poster').getAttribute('aria-label')).to.equal(`Play video ${VIDEO_ID}`);
  });

  it('does not request a title when the author already named the video', async () => {
    stubOembed({ title: 'Some other title' });
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">Author Kit basics</a></p>`);

    await init(block);
    await flush();

    expect(window.fetch.called).to.equal(false);
    expect(block.querySelector('.video-poster').getAttribute('aria-label'))
      .to.equal('Play video: Author Kit basics');
  });

  it('titles the player with the fetched title when played afterwards', async () => {
    stubOembed({ title: 'Author Kit basics' });
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);
    await init(block);
    await flush();

    block.querySelector('.video-poster').click();

    expect(block.querySelector('iframe').title).to.equal('Author Kit basics');
  });

  it('does nothing when the player already replaced the poster', async () => {
    stubOembed({ title: 'Late title' });
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">${WATCH_URL}</a></p>`);
    await init(block);

    block.querySelector('.video-poster').click();
    await flush();

    expect(block.querySelector('iframe').title).to.equal(`video ${VIDEO_ID}`);
  });
});

const ADOBE_ID = '3503885';
const ADOBE_URL = `https://video.tv.adobe.com/v/${ADOBE_ID}`;

describe('getAdobeVideoId', () => {
  it('reads the id from a /v/ URL', () => {
    expect(getAdobeVideoId(ADOBE_URL)).to.equal(ADOBE_ID);
  });

  it('reads the id from a URL with a trailing slash', () => {
    expect(getAdobeVideoId(`${ADOBE_URL}/`)).to.equal(ADOBE_ID);
  });

  it('keeps the tracking suffix, which belongs to the embed URL', () => {
    expect(getAdobeVideoId('https://video.tv.adobe.com/v/3477418t1/')).to.equal('3477418t1');
  });

  it('reads the id when extra path segments follow', () => {
    expect(getAdobeVideoId(`${ADOBE_URL}/author-kit/`)).to.equal(ADOBE_ID);
  });

  it('reads the id when a query string follows', () => {
    expect(getAdobeVideoId(`${ADOBE_URL}/?quality=12&learn=on`)).to.equal(ADOBE_ID);
  });

  it('rejects a URL on another host', () => {
    expect(getAdobeVideoId(`https://video.tv.example.com/v/${ADOBE_ID}`)).to.equal('');
  });

  it('rejects a host that merely ends in the Adobe host', () => {
    expect(getAdobeVideoId(`https://evilvideo.tv.adobe.com.bad.com/v/${ADOBE_ID}`)).to.equal('');
  });

  it('rejects a path that is not /v/', () => {
    expect(getAdobeVideoId(`https://video.tv.adobe.com/watch/${ADOBE_ID}`)).to.equal('');
  });

  it('rejects a non-numeric id', () => {
    expect(getAdobeVideoId('https://video.tv.adobe.com/v/not-a-number')).to.equal('');
  });

  it('rejects a non-http protocol', () => {
    expect(getAdobeVideoId(`ftp://video.tv.adobe.com/v/${ADOBE_ID}`)).to.equal('');
  });

  it('rejects an unparseable URL', () => {
    expect(getAdobeVideoId('not a url')).to.equal('');
  });

  it('rejects an empty value', () => {
    expect(getAdobeVideoId('')).to.equal('');
  });
});

describe('getVideoSource', () => {
  it('identifies an Adobe video and keeps the authored params', () => {
    const source = getVideoSource(`${ADOBE_URL}/?t=30&learn=on`);

    expect(source.provider).to.equal('adobe');
    expect(source.id).to.equal(ADOBE_ID);
    expect(source.params.get('t')).to.equal('30');
    expect(source.params.get('learn')).to.equal('on');
  });

  it('identifies a YouTube video', () => {
    expect(getVideoSource(WATCH_URL).provider).to.equal('youtube');
  });

  it('returns null for an unsupported host', () => {
    expect(getVideoSource('https://example.com/clip') === null).to.equal(true);
  });
});

describe('video block, Adobe Video Publishing Cloud', () => {
  function stubOembed(payload) {
    window.fetch.resolves({ ok: true, json: async () => payload });
  }

  it('builds a poster from the Adobe video frame', async () => {
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}">${ADOBE_URL}</a></p>`);

    await init(block);

    expect(block.querySelector('.video-media img').getAttribute('src'))
      .to.equal(`https://video.tv.adobe.com/v/${ADOBE_ID}?format=jpeg`);
  });

  it('accepts a plain-text Adobe URL', async () => {
    const { block } = makeBlock(`<p>${ADOBE_URL}</p>`);

    await init(block);

    expect(block.querySelector('.video-poster') === null).to.equal(false);
  });

  it('plays in an Adobe player iframe', async () => {
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}">${ADOBE_URL}</a></p>`);
    await init(block);

    block.querySelector('.video-poster').click();

    const src = new URL(block.querySelector('iframe').src);
    expect(src.origin).to.equal('https://video.tv.adobe.com');
    expect(src.pathname).to.equal(`/v/${ADOBE_ID}/`);
    expect(src.searchParams.get('autoplay')).to.equal('1');
    expect(src.searchParams.get('hidetitle')).to.equal('1');
    expect(src.searchParams.get('captions')).to.equal('1');
  });

  it('keeps the authored player params and the tracking suffix', async () => {
    const href = 'https://video.tv.adobe.com/v/3477418t1/?t=30&learn=on';
    const { block } = makeBlock(`<p><a href="${href}">${href}</a></p>`);
    await init(block);

    block.querySelector('.video-poster').click();

    const src = new URL(block.querySelector('iframe').src);
    expect(src.pathname).to.equal('/v/3477418t1/');
    expect(src.searchParams.get('t')).to.equal('30');
    expect(src.searchParams.get('learn')).to.equal('on');
  });

  it('does not override a player option the author set', async () => {
    const href = `${ADOBE_URL}/?hidetitle=0&captions=0`;
    const { block } = makeBlock(`<p><a href="${href}">${href}</a></p>`);
    await init(block);

    block.querySelector('.video-poster').click();

    const src = new URL(block.querySelector('iframe').src);
    expect(src.searchParams.get('hidetitle')).to.equal('0');
    expect(src.searchParams.get('captions')).to.equal('0');
  });

  it('requests the title from the Adobe oEmbed endpoint', async () => {
    stubOembed({ title: 'Spectrum 2 in five minutes' });
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}">${ADOBE_URL}</a></p>`);

    await init(block);
    await flush();

    const requested = new URL(window.fetch.firstCall.args[0]);
    expect(requested.origin + requested.pathname).to.equal('https://video.tv.adobe.com/oembed');
    expect(requested.searchParams.get('url')).to.equal(`https://video.tv.adobe.com/v/${ADOBE_ID}/`);
    expect(block.querySelector('.video-poster').getAttribute('aria-label'))
      .to.equal('Play video: Spectrum 2 in five minutes');
  });

  it('upgrades the small poster to the oEmbed thumbnail', async () => {
    stubOembed({ title: 'T', thumbnail_url: 'https://images-tv.adobe.com/mpcv3/1234/poster.jpg' });
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}">${ADOBE_URL}</a></p>`);

    await init(block);
    await flush();

    expect(block.querySelector('.video-media img').getAttribute('src'))
      .to.equal('https://images-tv.adobe.com/mpcv3/1234/poster.jpg');
  });

  it('ignores an oEmbed thumbnail served from another host', async () => {
    stubOembed({ title: 'T', thumbnail_url: 'https://evil.example.com/poster.jpg' });
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}">${ADOBE_URL}</a></p>`);

    await init(block);
    await flush();

    expect(block.querySelector('.video-media img').getAttribute('src'))
      .to.equal(`https://video.tv.adobe.com/v/${ADOBE_ID}?format=jpeg`);
  });

  it('ignores an insecure oEmbed thumbnail', async () => {
    stubOembed({ title: 'T', thumbnail_url: 'http://images-tv.adobe.com/mpcv3/1234/poster.jpg' });
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}">${ADOBE_URL}</a></p>`);

    await init(block);
    await flush();

    expect(block.querySelector('.video-media img').getAttribute('src'))
      .to.equal(`https://video.tv.adobe.com/v/${ADOBE_ID}?format=jpeg`);
  });

  it('still fetches oEmbed for the poster when the author named the video', async () => {
    stubOembed({ title: 'Provider title', thumbnail_url: 'https://images-tv.adobe.com/mpcv3/1234/poster.jpg' });
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}">Spectrum 2 basics</a></p>`);

    await init(block);
    await flush();

    // The poster improves, but the authored name is left alone.
    expect(block.querySelector('.video-media img').getAttribute('src'))
      .to.equal('https://images-tv.adobe.com/mpcv3/1234/poster.jpg');
    expect(block.querySelector('.video-poster').getAttribute('aria-label'))
      .to.equal('Play video: Spectrum 2 basics');
  });

  it('skips oEmbed when the author supplied both a name and a poster', async () => {
    stubOembed({ title: 'Provider title' });
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}"><img src="${PIXEL}" alt="Spectrum 2 basics"></a></p>`);

    await init(block);
    await flush();

    expect(window.fetch.called).to.equal(false);
  });

  it('never rewrites an authored poster', async () => {
    stubOembed({ title: 'T', thumbnail_url: 'https://images-tv.adobe.com/mpcv3/1234/poster.jpg' });
    const { block } = makeBlock(`<p><a href="${ADOBE_URL}"><img src="${PIXEL}" alt=""></a></p>`);

    await init(block);
    await flush();

    expect(block.querySelector('.video-media img').getAttribute('src')).to.equal(PIXEL);
  });
});

const MP4 = '/media/motion/button-bounce.mp4';
const CLIP_TITLE = 'Button opens with a bounce';

describe('video block, self-hosted video', () => {
  it('builds a native player from a plain-text MP4 URL', async () => {
    const { block } = makeBlock(`<p>${MP4}</p>`);

    await init(block);

    const video = block.querySelector('video');
    expect(video === null).to.equal(false);
    expect(video.getAttribute('src')).to.equal(new URL(MP4, window.location.href).href);
    expect(block.querySelector('.video-control').getAttribute('aria-label')).to.equal('Play video');
  });

  it('keeps the poster on an auto-blocked MP4 image link', async () => {
    const { section, link } = makeLink(MP4, `<img src="${PIXEL}" alt="${CLIP_TITLE}">`);

    await init(link);

    expect(section.querySelector('video').getAttribute('poster')).to.equal(PIXEL);
    expect(section.querySelector('.video-control').getAttribute('aria-label'))
      .to.equal(`Play ${CLIP_TITLE}`);
  });

  it('builds a native player rather than an embed facade', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`);

    await init(block);

    expect(block.querySelector('.video-stage video') === null).to.equal(false);
    expect(block.querySelector('.video-poster') === null).to.equal(true);
  });

  it('names the control from the link text', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`);

    await init(block);

    expect(block.querySelector('.video-control').getAttribute('aria-label'))
      .to.equal(`Play ${CLIP_TITLE}`);
  });

  it('uses a picture wrapped in the link as the poster', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}"><picture><img src="${PIXEL}" alt="${CLIP_TITLE}"></picture></a></p>`);

    await init(block);

    expect(block.querySelector('video').getAttribute('poster')).to.equal(PIXEL);
  });

  it('names the control from the poster alt when the link carries no text', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}"><img src="${PIXEL}" alt="${CLIP_TITLE}"></a></p>`);

    await init(block);

    expect(block.querySelector('.video-control').getAttribute('aria-label'))
      .to.equal(`Play ${CLIP_TITLE}`);
  });

  it('recognizes an MP4 carrying a query string', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}?v=2">${CLIP_TITLE}</a></p>`);

    await init(block);

    expect(block.querySelector('video') === null).to.equal(false);
  });

  it('does not mistake a page that merely mentions mp4 for a video', async () => {
    const { wrapper, block } = makeBlock('<p><a href="https://example.com/about-mp4">About</a></p>');
    document.body.append(wrapper);

    await init(block);

    expect(wrapper.isConnected).to.equal(false);
  });
});

describe('video block, caption', () => {
  it('renders content after the media as a caption', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p><p>What the motion shows.</p>`);

    await init(block);

    expect(block.querySelector('figcaption').textContent.trim()).to.equal('What the motion shows.');
  });

  it('groups the player and its caption in a figure', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p><p>What the motion shows.</p>`);

    await init(block);

    const figure = block.querySelector('figure');
    expect(figure.querySelector('.video-stage') === null).to.equal(false);
    expect(figure.querySelector('figcaption') === null).to.equal(false);
  });

  it('keeps markup authored inside the caption', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p><p>See the <em>ease</em>.</p>`);

    await init(block);

    expect(block.querySelector('figcaption em').textContent).to.equal('ease');
  });

  it('omits the caption when nothing follows the media', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`);

    await init(block);

    expect(block.querySelector('figcaption') === null).to.equal(true);
  });

  it('captions an embedded video too', async () => {
    const { block } = makeBlock(`<p><a href="${WATCH_URL}">Author Kit basics</a></p><p>Why it matters.</p>`);

    await init(block);

    expect(block.querySelector('figcaption').textContent.trim()).to.equal('Why it matters.');
  });
});

describe('video block, aspect ratio', () => {
  async function aspectOf(ratioClass) {
    const { block } = makeBlock(
      `<p><a href="${MP4}">${CLIP_TITLE}</a></p>`,
      ...(ratioClass ? [ratioClass] : []),
    );
    await init(block);
    return [...block.classList].filter((c) => c.startsWith('aspect-'));
  }

  it('normalizes the authored token to an aspect class', async () => {
    expect(await aspectOf('16-9')).to.deep.equal(['aspect-16-9']);
  });

  it('removes the raw authored token', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`, '4-3');

    await init(block);

    expect(block.classList.contains('4-3')).to.equal(false);
    expect(block.classList.contains('aspect-4-3')).to.equal(true);
  });

  it('accepts a token that is already prefixed', async () => {
    expect(await aspectOf('aspect-9-16')).to.deep.equal(['aspect-9-16']);
  });

  it('supports every ratio the spec lists', async () => {
    expect(await aspectOf('1-1')).to.deep.equal(['aspect-1-1']);
    expect(await aspectOf('9-16')).to.deep.equal(['aspect-9-16']);
  });

  it('falls back to widescreen for a ratio that is not supported', async () => {
    expect(await aspectOf('16-0')).to.deep.equal(['aspect-16-9']);
  });

  it('defaults to widescreen when no ratio is authored', async () => {
    expect(await aspectOf()).to.deep.equal(['aspect-16-9']);
  });

  it('leaves a size class alone', async () => {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`, 'medium');

    await init(block);

    expect(block.classList.contains('medium')).to.equal(true);
  });
});

describe('video block, a link a block already owns', () => {
  /** Mirrors decorateLinks, which marks every anchor in a section. */
  function autoBlock(link) {
    link.classList.add('video', 'auto-block');
    return link;
  }

  it('leaves background video links for the hero to decorate', async () => {
    const hero = document.createElement('div');
    hero.className = 'hero';
    hero.innerHTML = `
      <div><div><p><a href="${MP4}"><picture><img src="${PIXEL}" alt=""></picture></a></p></div></div>
      <div><div><h1>Motion guidelines</h1></div></div>
    `;
    const link = hero.querySelector('a');

    await init(autoBlock(link));

    expect(hero.contains(link)).to.equal(true);
    expect(link.classList.contains('auto-block')).to.equal(false);
    await initHero(hero);

    const video = hero.querySelector('.hero-background video');
    expect(video.loop).to.equal(true);
    expect(video.muted).to.equal(true);
    expect(video.inert).to.equal(true);
    expect(hero.querySelector('.video-control') === null).to.equal(true);
  });

  it('still auto-blocks a video link in the hero foreground', async () => {
    const hero = document.createElement('div');
    hero.className = 'hero';
    hero.innerHTML = `
      <div><div><picture><img src="${PIXEL}" alt=""></picture></div></div>
      <div><div><p><a href="${MP4}">${CLIP_TITLE}</a></p></div></div>
    `;

    await init(autoBlock(hero.querySelector('a')));

    expect(hero.querySelector('video') === null).to.equal(false);
    expect(hero.querySelector('.video-control').getAttribute('aria-label'))
      .to.equal(`Play ${CLIP_TITLE}`);
  });

  it('leaves a link inside an authored video block to that block', async () => {
    const { wrapper, block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`, 'large');
    document.body.append(wrapper);
    const link = block.querySelector('a');

    // Link blocks load before blocks, so the anchor is decorated first.
    await init(autoBlock(link));
    await init(block);

    expect(block.isConnected).to.equal(true);
    expect(block.classList.contains('large')).to.equal(true);
    expect(block.querySelector('.video-stage video') === null).to.equal(false);
    expect(block.querySelector('.video-control').getAttribute('aria-label'))
      .to.equal(`Play ${CLIP_TITLE}`);
  });

  it('keeps the aspect class the author put on the owning block', async () => {
    const { wrapper, block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`, 'large', '4-3');
    document.body.append(wrapper);

    await init(autoBlock(block.querySelector('a')));
    await init(block);

    expect(block.classList.contains('aspect-4-3')).to.equal(true);
    expect(block.querySelectorAll('.video-stage').length).to.equal(1);
  });

  it('strips the auto-block classes it declined to use', async () => {
    const { wrapper, block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`);
    document.body.append(wrapper);
    const link = block.querySelector('a');

    await init(autoBlock(link));

    expect(link.classList.contains('video')).to.equal(false);
    expect(link.classList.contains('auto-block')).to.equal(false);
    expect(link.isConnected).to.equal(true);
  });

  it('leaves a link inside a usage panel to that block', async () => {
    const panel = document.createElement('div');
    panel.className = 'usage';
    panel.innerHTML = `<div><div><p><a href="${MP4}">${CLIP_TITLE}</a></p></div></div>`;
    document.body.append(panel);
    const link = panel.querySelector('a');

    await init(autoBlock(link));

    expect(link.isConnected).to.equal(true);
    expect(panel.querySelector('.video-stage') === null).to.equal(true);
    panel.remove();
  });

  it('still auto-blocks a link that no block owns', async () => {
    const { section, link } = makeLink(MP4, CLIP_TITLE);

    await init(link);

    expect(section.querySelector('.video-stage video') === null).to.equal(false);
  });
});

describe('video block, size', () => {
  async function sizeOf(...classes) {
    const { block } = makeBlock(`<p><a href="${MP4}">${CLIP_TITLE}</a></p>`, ...classes);
    await init(block);
    return [...block.classList].filter((name) => ['small', 'medium', 'large'].includes(name));
  }

  it('defaults to large when the author gives no size', async () => {
    expect(await sizeOf()).to.deep.equal(['large']);
  });

  it('defaults to large when only a ratio is authored', async () => {
    expect(await sizeOf('4-3')).to.deep.equal(['large']);
  });

  it('leaves an authored size alone', async () => {
    expect(await sizeOf('small')).to.deep.equal(['small']);
    expect(await sizeOf('medium')).to.deep.equal(['medium']);
  });

  it('does not add a second size to a block already sized large', async () => {
    expect(await sizeOf('large')).to.deep.equal(['large']);
  });

  it('sizes a link-authored video too', async () => {
    const { section, link } = makeLink(MP4, CLIP_TITLE);

    await init(link);

    expect(section.querySelector('.video').classList.contains('large')).to.equal(true);
  });
});
