import { loadStyle } from '../ak.js';

const PLAYER_STYLES = '/blocks/video/video.css';
const DEFAULT_TITLE = 'video';

const ICON_SIZE = 20;

/** The glyph each control state shows. */
const CONTROL_ICONS = {
  paused: 'playfilled',
  playing: 'pausefilled',
};

let stylesPromise;
let iconsWarmed = false;

/**
 * Requests the shared stylesheet once per page, and resolves when it has
 * applied. Exported because the embed facade draws the same control without
 * building a player, and because a caller that can wait should: the control
 * animates its background, so arriving stylesheet rules fade it in.
 *
 * @returns {Promise<void>}
 */
export function loadPlayerStyles() {
  if (!stylesPromise) { stylesPromise = loadStyle(PLAYER_STYLES); }
  return stylesPromise;
}

/**
 * URL of a glyph in the site-wide icon set.
 *
 * @param {string} name Icon name, without the s2-icon prefix or size suffix
 * @returns {string}
 */
function iconSrc(name) {
  return `/img/icons/s2-icon-${name}-${ICON_SIZE}-n.svg`;
}

/**
 * Fetches both glyphs once per page. The control swaps image on activation,
 * and without this the pause glyph is still loading at that moment, so the
 * button sits empty for a beat the first time a reader presses play.
 */
function warmIcons() {
  if (iconsWarmed) { return; }
  iconsWarmed = true;
  Object.values(CONTROL_ICONS).forEach((name) => {
    const href = iconSrc(name);
    if (document.head.querySelector(`link[rel="preload"][href="${href}"]`)) { return; }
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = href;
    document.head.append(link);
  });
}

/**
 * Decorative glyph from the site-wide icon set.
 *
 * Referenced as an image rather than through `<use href="...#icon">`: the
 * icon files on this origin carry no `id`, so a fragment reference resolves
 * to nothing. An image also keeps this module free of the config that
 * `getSvgRef` reads when it is imported, which fixtures set afterwards.
 *
 * The glyphs are filled white in the file, which is the colour the spec
 * calls for, so `currentColor` does not reach them.
 *
 * @param {string} name Icon name, without the s2-icon prefix or size suffix
 * @param {string} [className] Class for the element
 * @returns {HTMLImageElement}
 */
export function buildIcon(name, className) {
  const img = document.createElement('img');
  img.src = iconSrc(name);
  img.alt = '';
  img.width = ICON_SIZE;
  img.height = ICON_SIZE;
  img.setAttribute('aria-hidden', 'true');
  if (className) { img.className = className; }
  return img;
}

/**
 * Reveals the visible control when its full-stage button gets keyboard focus.
 *
 * @param {HTMLButtonElement} button The native or provider play control
 */
export function revealControlOnFocus(button) {
  button.addEventListener('focus', () => {
    if (!button.matches(':focus-visible')) { return; }
    // Let the browser finish scrolling the full-stage focus target first.
    requestAnimationFrame(() => {
      if (document.activeElement !== button) { return; }
      button.querySelector('.video-control-face').scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'instant',
      });
    });
  });
}

/**
 * Puts the control in a state: its glyph, and the action its name promises.
 *
 * @param {HTMLButtonElement} button The play/pause control
 * @param {'paused'|'playing'} state Control state
 * @param {string} title Video title, which the name is built from
 */
function setState(button, state, title) {
  button.dataset.state = state;
  button.setAttribute('aria-label', `${state === 'playing' ? 'Pause' : 'Play'} ${title}`);

  // The face persists across state changes, so its background transition is
  // not restarted every time the glyph swaps.
  let face = button.querySelector('.video-control-face');
  if (!face) {
    face = document.createElement('span');
    face.className = 'video-control-face';
    button.append(face);
  }
  face.replaceChildren(buildIcon(CONTROL_ICONS[state], 'video-control-icon'));
}

/**
 * Builds a player for a self-hosted video: a stage holding the media and a
 * single play/pause control. The media carries no `controls` attribute, which
 * is what keeps the scrubber, quality menu, and fullscreen button out.
 * Playback starts paused, so a reader opts in, and runs through once.
 *
 * @param {object} options
 * @param {string} options.src Video URL
 * @param {string} [options.poster] Poster image URL
 * @param {string} [options.title] Video title, used to name the control
 * @returns {HTMLDivElement} The stage element
 */
export default function buildVideoPlayer({ src, poster, title } = {}) {
  loadPlayerStyles();
  warmIcons();
  const name = String(title ?? '').trim() || DEFAULT_TITLE;

  const stage = document.createElement('div');
  stage.className = 'video-stage';

  const video = document.createElement('video');
  video.src = src;
  video.setAttribute('playsinline', '');
  // A poster already shows what the paused video looks like, so nothing is
  // fetched until a reader presses play. Without one, metadata buys a first
  // frame rather than an empty stage.
  if (poster) { video.poster = poster; }
  video.preload = poster ? 'none' : 'metadata';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'video-control';
  setState(button, 'paused', name);
  revealControlOnFocus(button);

  // The media events are the source of truth, so the name stays accurate even
  // when something other than this control starts or stops playback.
  video.addEventListener('play', () => setState(button, 'playing', name));
  video.addEventListener('pause', () => setState(button, 'paused', name));
  video.addEventListener('ended', () => setState(button, 'paused', name));

  // Read the control's own state rather than `video.paused`: a rejected
  // play() leaves the media paused, and the next activation should retry.
  button.addEventListener('click', () => {
    if (button.dataset.state === 'playing') {
      video.pause();
    } else {
      video.play();
    }
  });

  stage.append(video, button);
  return stage;
}

/**
 * Whether the URL points at a video file this project plays itself, rather
 * than a page on a provider that brings its own player.
 *
 * @param {string} href Candidate URL
 * @returns {boolean}
 */
export function isVideoFile(href) {
  try {
    return /\.mp4$/i.test(new URL(href, window.location.href).pathname);
  } catch {
    return false;
  }
}

/**
 * Whether `text` names the video rather than repeating its URL.
 *
 * @param {string} text Authored link text
 * @param {string} href Authored URL
 * @returns {boolean}
 */
function isCustomText(text, href) {
  return Boolean(text) && text !== href && !/^https?:\/\//i.test(text);
}

/**
 * The video's name, for the control's accessible name. Prefers link text that
 * names the video; falls back to the alt of a poster the link wraps, which is
 * the only text an author writes when the link is an image.
 *
 * @param {HTMLAnchorElement} [link] Authored media link
 * @param {string} [href] Resolved media URL
 * @returns {string}
 */
export function getVideoTitle(link, href = link?.href) {
  if (!link) { return ''; }
  const text = link.textContent.trim();
  if (isCustomText(text, href)) { return text; }
  return link.querySelector('img')?.getAttribute('alt')?.trim() || '';
}

/**
 * Builds a player from an authored link, taking the poster and the name from
 * whatever the link wraps. Returns null when the link is not a video file, so
 * a caller can leave other links alone.
 *
 * @param {HTMLAnchorElement} [link] Authored media link
 * @returns {HTMLDivElement|null}
 */
export function buildPlayerFromLink(link) {
  const href = link?.href;
  if (!href || !isVideoFile(href)) { return null; }
  return buildVideoPlayer({
    src: href,
    poster: link.querySelector('img')?.getAttribute('src') || undefined,
    title: getVideoTitle(link, href),
  });
}
