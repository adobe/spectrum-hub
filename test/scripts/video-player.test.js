import { expect } from '@esm-bundle/chai';
import { setConfig } from '../../scripts/ak.js';
import buildVideoPlayer, { buildPlayerFromLink, isVideoFile } from '../../scripts/utils/video-player.js';

setConfig({ codeBase: '' });

// A data URI, so `preload` never puts a request on the wire during tests.
const SRC = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28y';
const TITLE = 'Button opens with a bounce';
// 1x1 transparent GIF, so a fixture poster never hits the network.
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

let stage;

/**
 * Builds a player and keeps the element reachable for cleanup. Playback is
 * stubbed because jsdom-free browsers refuse to play a file that is not there,
 * and the control's state is driven by the media events, not by the stub.
 */
function makePlayer(options = {}) {
  stage = buildVideoPlayer({ src: SRC, title: TITLE, ...options });
  const video = stage.querySelector('video');
  video.play = () => {
    video.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  video.pause = () => video.dispatchEvent(new Event('pause'));
  document.body.append(stage);
  return { stage, video, button: stage.querySelector('button') };
}

afterEach(() => {
  // Drop the media source and reload, so the browser releases the decoder
  // instead of leaving one pending per test for the rest of the run.
  const video = stage?.querySelector('video');
  if (video) {
    video.removeAttribute('src');
    video.load();
  }
  stage?.remove();
  stage = null;
});

describe('buildVideoPlayer, markup', () => {
  it('builds a stage holding a video and a control', () => {
    const { stage: el, video, button } = makePlayer();

    expect(el.classList.contains('video-stage')).to.equal(true);
    expect(video === null).to.equal(false);
    expect(button.type).to.equal('button');
    expect(button.classList.contains('video-control')).to.equal(true);
  });

  it('omits native controls, so the scrubber and fullscreen stay hidden', () => {
    const { video } = makePlayer();

    expect(video.hasAttribute('controls')).to.equal(false);
  });

  it('does not autoplay', () => {
    const { video } = makePlayer();

    expect(video.hasAttribute('autoplay')).to.equal(false);
    expect(video.autoplay).to.equal(false);
  });

  it('starts paused', () => {
    const { video, button } = makePlayer();

    expect(video.paused).to.equal(true);
    expect(button.dataset.state).to.equal('paused');
  });

  it('does not loop, which is out of scope until the safety rule is agreed', () => {
    const { video } = makePlayer();

    expect(video.loop).to.equal(false);
  });

  it('plays inline on iOS rather than going fullscreen', () => {
    const { video } = makePlayer();

    expect(video.hasAttribute('playsinline')).to.equal(true);
  });

  it('preloads metadata when there is no poster, so a first frame shows', () => {
    const { video } = makePlayer();

    expect(video.getAttribute('preload')).to.equal('metadata');
  });

  it('preloads nothing when a poster stands in for the first frame', () => {
    const { video } = makePlayer({ poster: PIXEL });

    expect(video.getAttribute('preload')).to.equal('none');
  });

  it('sets the source', () => {
    const { video } = makePlayer();

    expect(video.getAttribute('src')).to.equal(SRC);
  });

  it('sets a poster when one is supplied', () => {
    const { video } = makePlayer({ poster: PIXEL });

    expect(video.getAttribute('poster')).to.equal(PIXEL);
  });

  it('omits the poster attribute when none is supplied', () => {
    const { video } = makePlayer();

    expect(video.hasAttribute('poster')).to.equal(false);
  });

  it('hides the control icon from assistive technology', () => {
    const { button } = makePlayer();
    const icon = button.querySelector('img');

    expect(icon.getAttribute('aria-hidden')).to.equal('true');
    expect(icon.getAttribute('alt')).to.equal('');
  });
});

describe('buildVideoPlayer, accessible name', () => {
  it('names the control for the video it plays', () => {
    const { button } = makePlayer();

    expect(button.getAttribute('aria-label')).to.equal(`Play ${TITLE}`);
  });

  it('falls back to a generic name when no title is supplied', () => {
    const { button } = makePlayer({ title: '' });

    expect(button.getAttribute('aria-label')).to.equal('Play video');
  });

  it('relabels to pause once the video is playing', () => {
    const { video, button } = makePlayer();

    video.dispatchEvent(new Event('play'));

    expect(button.getAttribute('aria-label')).to.equal(`Pause ${TITLE}`);
  });

  it('relabels back to play when the video pauses', () => {
    const { video, button } = makePlayer();
    video.dispatchEvent(new Event('play'));

    video.dispatchEvent(new Event('pause'));

    expect(button.getAttribute('aria-label')).to.equal(`Play ${TITLE}`);
  });

  it('relabels back to play when the video plays through', () => {
    const { video, button } = makePlayer();
    video.dispatchEvent(new Event('play'));

    video.dispatchEvent(new Event('ended'));

    expect(button.getAttribute('aria-label')).to.equal(`Play ${TITLE}`);
  });

  it('relabels the generic name too', () => {
    const { video, button } = makePlayer({ title: '' });

    video.dispatchEvent(new Event('play'));

    expect(button.getAttribute('aria-label')).to.equal('Pause video');
  });
});

describe('buildVideoPlayer, control', () => {
  it('plays the video when the control is activated', () => {
    const { video, button } = makePlayer();
    let played = false;
    video.play = () => {
      played = true;
      return Promise.resolve();
    };

    button.click();

    expect(played).to.equal(true);
  });

  it('pauses the video when the control is activated while playing', () => {
    const { video, button } = makePlayer();
    video.dispatchEvent(new Event('play'));
    let paused = false;
    video.pause = () => { paused = true; };

    button.click();

    expect(paused).to.equal(true);
  });

  it('shows the play glyph from the site icon set while paused', () => {
    const { button } = makePlayer();

    expect(button.querySelector('img').getAttribute('src'))
      .to.equal('/img/icons/s2-icon-playfilled-20-n.svg');
  });

  it('shows the pause glyph while playing', () => {
    const { video, button } = makePlayer();

    video.dispatchEvent(new Event('play'));

    expect(button.querySelector('img').getAttribute('src'))
      .to.equal('/img/icons/s2-icon-pausefilled-20-n.svg');
  });

  it('classes the glyph so the stylesheet can size it', () => {
    const { button } = makePlayer();

    expect(button.querySelector('img').getAttribute('class')).to.equal('video-control-icon');
  });

  it('swaps the icon when the video starts playing', () => {
    const { video, button } = makePlayer();
    const pausedIcon = button.innerHTML;

    video.dispatchEvent(new Event('play'));

    expect(button.innerHTML === pausedIcon).to.equal(false);
    expect(button.dataset.state).to.equal('playing');
  });

  it('restores the icon when the video ends', () => {
    const { video, button } = makePlayer();
    const pausedIcon = button.innerHTML;
    video.dispatchEvent(new Event('play'));

    video.dispatchEvent(new Event('ended'));

    expect(button.innerHTML === pausedIcon).to.equal(true);
    expect(button.dataset.state).to.equal('paused');
  });

  it('keeps focus on the control across activation', () => {
    const { button } = makePlayer();
    button.focus();

    button.click();

    expect(document.activeElement === button).to.equal(true);
  });

  it('tracks playback it did not start, so the label never goes stale', () => {
    const { video, button } = makePlayer();

    // Something other than the control starts the video.
    video.dispatchEvent(new Event('play'));

    expect(button.dataset.state).to.equal('playing');
    expect(button.getAttribute('aria-label')).to.equal(`Pause ${TITLE}`);
  });
});

describe('isVideoFile', () => {
  it('recognizes an MP4 path', () => {
    expect(isVideoFile('/media/motion/panel-ease.mp4')).to.equal(true);
  });

  it('ignores the query string', () => {
    expect(isVideoFile('/media/motion/panel-ease.mp4?v=2')).to.equal(true);
  });

  it('rejects a page that merely mentions mp4', () => {
    expect(isVideoFile('https://example.com/about-mp4')).to.equal(false);
  });

  it('rejects a provider page', () => {
    expect(isVideoFile('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).to.equal(false);
  });

  it('rejects an unparseable value', () => {
    expect(isVideoFile('not a url')).to.equal(false);
  });
});

describe('buildPlayerFromLink', () => {
  function makeLink(html, href = SRC) {
    const p = document.createElement('p');
    p.innerHTML = `<a href="${href}">${html}</a>`;
    document.body.append(p);
    stage = p;
    return p.querySelector('a');
  }

  it('builds a player from a link to a video file', () => {
    const player = buildPlayerFromLink(makeLink(TITLE, '/media/motion/panel-ease.mp4'));

    expect(player.classList.contains('video-stage')).to.equal(true);
    expect(player.querySelector('.video-control').getAttribute('aria-label')).to.equal(`Play ${TITLE}`);
  });

  it('takes the poster and name from a wrapped image', () => {
    const link = makeLink(`<img src="${PIXEL}" alt="${TITLE}">`, '/media/motion/panel-ease.mp4');

    const player = buildPlayerFromLink(link);

    expect(player.querySelector('video').getAttribute('poster')).to.equal(PIXEL);
    expect(player.querySelector('.video-control').getAttribute('aria-label')).to.equal(`Play ${TITLE}`);
  });

  it('returns null for a link that is not a video file', () => {
    expect(buildPlayerFromLink(makeLink('Read more', '/guidelines/motion')) === null).to.equal(true);
  });

  it('returns null when there is no link', () => {
    expect(buildPlayerFromLink(null) === null).to.equal(true);
  });
});

describe('buildVideoPlayer, glyph loading', () => {
  it('preloads both glyphs, so the first press does not flash an empty button', () => {
    makePlayer();

    const preloaded = [...document.head.querySelectorAll('link[rel="preload"][as="image"]')]
      .map((link) => link.getAttribute('href'));

    expect(preloaded).to.include('/img/icons/s2-icon-playfilled-20-n.svg');
    expect(preloaded).to.include('/img/icons/s2-icon-pausefilled-20-n.svg');
  });

  it('preloads them once, however many players a page holds', () => {
    makePlayer();
    makePlayer();

    const pauseLinks = document.head
      .querySelectorAll('link[rel="preload"][href$="s2-icon-pausefilled-20-n.svg"]');

    expect(pauseLinks.length).to.equal(1);
  });
});
