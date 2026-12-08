import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { setConfig } from '../../scripts/ak.js';
import buildVideoPlayer, { isVideoFile } from '../../scripts/utils/video-player.js';

setConfig({ codeBase: '' });

// A data URI, so `preload` never puts a request on the wire during tests.
const SRC = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28y';
const TITLE = 'Button opens with a bounce';
// 1x1 transparent GIF, so a fixture poster never hits the network.
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

let stage;
let log;
let sandbox;

beforeEach(() => {
  sandbox = sinon.createSandbox();
  log = sandbox.spy();
  sandbox.stub(IntersectionObserver.prototype, 'observe');
  setConfig({ log });
});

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
  sandbox.restore();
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

  it('defers posterless metadata loading until the stage becomes visible', () => {
    const { stage: el, video } = makePlayer();

    expect(video.preload).to.equal('none');
    expect(video.hasAttribute('src')).to.equal(false);

    el.callback?.(el);

    expect(video.preload).to.equal('metadata');
    expect(video.getAttribute('src')).to.equal(SRC);
  });

  it('initializes the source synchronously on Play before intersection', () => {
    const { video, button } = makePlayer();
    let sourceOnPlay;
    video.play = () => {
      sourceOnPlay = video.getAttribute('src');
      return Promise.resolve();
    };

    button.click();

    expect(sourceOnPlay).to.equal(SRC);
  });

  it('does not reassign the source when intersection follows Play', async () => {
    const { stage: el, video, button } = makePlayer();
    const mutations = [];
    const observer = new MutationObserver((records) => mutations.push(...records));
    observer.observe(video, { attributes: true, attributeFilter: ['src'] });

    try {
      button.click();
      el.callback?.(el);
      await Promise.resolve();

      expect(video.getAttribute('src')).to.equal(SRC);
      expect(mutations).to.have.lengthOf(1);
      expect(button.dataset.state).to.equal('playing');
    } finally {
      observer.disconnect();
    }
  });

  it('does not replace an externally supplied live source on intersection or Play', () => {
    const { video } = makePlayer();
    const canvas = document.createElement('canvas');
    const stream = canvas.captureStream();
    video.srcObject = stream;

    try {
      stage.callback?.(stage);
      stage.querySelector('button').click();

      expect(video.hasAttribute('src')).to.equal(false);
      expect(video.srcObject).to.equal(stream);
    } finally {
      video.srcObject = null;
      stream.getTracks().forEach((track) => track.stop());
    }
  });

  it('preloads nothing when a poster stands in for the first frame', () => {
    const { video } = makePlayer({ poster: PIXEL });

    expect(video.getAttribute('preload')).to.equal('none');
  });

  it('leaves a poster-backed source unset until Play', () => {
    const { video, button } = makePlayer({ poster: PIXEL });

    expect(video.hasAttribute('src')).to.equal(false);

    button.click();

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

describe('buildVideoPlayer, playback failures', () => {
  it('announces rejected playback without losing focus or the retry control', async () => {
    const { stage: el, video, button } = makePlayer();
    const error = new DOMException('Playback was blocked', 'NotAllowedError');
    const rejected = Promise.reject(error);
    // Keep a missing player rejection handler from interrupting the test runner.
    rejected.catch(() => {});
    video.play = () => rejected;
    button.focus();

    button.click();
    await rejected.catch(() => {});

    const status = el.querySelector('[role="status"]');
    expect(status?.textContent).to.equal('Video could not be played. Try again.');
    expect(status.classList.contains('visually-hidden')).to.equal(false);
    expect(button.getAttribute('aria-label')).to.equal(`Play ${TITLE}`);
    expect(document.activeElement).to.equal(button);
    expect(log.calledOnceWithExactly(error)).to.equal(true);
  });

  it('reports a media error and its rejected play promise only once', async () => {
    const { stage: el, video, button } = makePlayer();
    const error = { code: 4, message: 'Unsupported source' };
    Object.defineProperty(video, 'error', { configurable: true, value: error });
    const rejected = Promise.reject(new DOMException(error.message, 'NotSupportedError'));
    rejected.catch(() => {});
    video.play = () => {
      video.dispatchEvent(new Event('play'));
      video.dispatchEvent(new Event('error'));
      return rejected;
    };

    button.click();
    await rejected.catch(() => {});

    expect(el.querySelector('[role="status"]')?.textContent)
      .to.equal('Video could not be played. Try again.');
    expect(button.dataset.state).to.equal('paused');
    expect(log.calledOnceWithExactly(error)).to.equal(true);
  });

  it('reloads failed media on manual retry and clears the feedback', () => {
    const { stage: el, video, button } = makePlayer();
    const error = { code: 2, message: 'Network failure' };
    Object.defineProperty(video, 'error', { configurable: true, value: error });
    video.dispatchEvent(new Event('error'));
    const load = sinon.spy(video, 'load');
    button.focus();

    button.click();

    expect(load.calledOnce).to.equal(true);
    expect(button.dataset.state).to.equal('playing');
    expect(el.querySelector('[role="status"]').textContent).to.equal('');
    expect(document.activeElement).to.equal(button);
    expect(log.calledOnceWithExactly(error)).to.equal(true);
  });

  it('does not report playback interrupted by a pause as a failure', async () => {
    const { stage: el, video, button } = makePlayer();
    const rejected = Promise.reject(new DOMException('Playback interrupted', 'AbortError'));
    rejected.catch(() => {});
    video.play = () => rejected;

    button.click();
    await rejected.catch(() => {});

    expect(el.querySelector('[role="status"]')?.textContent || '').to.equal('');
    expect(button.dataset.state).to.equal('paused');
    expect(log.called).to.equal(false);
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
