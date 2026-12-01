import { loadStyle } from '../ak.js';

const PLAYER_STYLES = '/styles/video-player.css';
const DEFAULT_TITLE = 'video';

/*
 * Placeholders for S2_Icon_PlayFilled_20_N and S2_Icon_PauseFilled_20_N.
 * Swap for the DA-hosted glyphs once their paths are known; only buildIcon
 * needs to change.
 */
const ICON_PATHS = {
  paused: 'M7 4.5 15.5 10 7 15.5Z',
  playing: 'M6.5 5h2.5v10H6.5zM11 5h2.5v10H11z',
};

let stylesRequested = false;

/** Requests the shared stylesheet once per page. */
function ensureStyles() {
  if (stylesRequested) { return; }
  stylesRequested = true;
  loadStyle(PLAYER_STYLES);
}

/**
 * Decorative glyph for the control's current state.
 *
 * @param {'paused'|'playing'} state Control state
 * @returns {SVGElement}
 */
function buildIcon(state) {
  const svg = `<svg class="video-control-icon" viewBox="0 0 20 20" width="20" height="20"
    fill="currentColor" aria-hidden="true" focusable="false"><path d="${ICON_PATHS[state]}"/></svg>`;
  return document.createRange().createContextualFragment(svg).firstElementChild;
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
  button.replaceChildren(buildIcon(state));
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
  ensureStyles();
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
