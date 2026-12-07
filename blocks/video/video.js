import { getConfig } from '../../scripts/ak.js';
import observe from '../../scripts/utils/observer.js';
import buildVideoPlayer, {
  buildIcon,
  loadPlayerStyles,
  revealControlOnFocus,
  getVideoTitle,
  isVideoFile,
} from '../../scripts/utils/video-player.js';

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'];
const YOUTUBE_ID_PATHS = ['embed', 'shorts', 'live', 'v'];
const DEFAULT_PLAY_LABEL = 'Play video';
const YOUTUBE_POSTER_PLACEHOLDER_WIDTH = 120;
const ADOBE_VIDEO_ORIGIN = 'https://video.tv.adobe.com';
const ADOBE_VIDEO_HOST = 'video.tv.adobe.com';
const ADOBE_POSTER_HOST = 'images-tv.adobe.com';
/** Numeric id with an optional registered tracking suffix, e.g. 3477418t1. */
const ADOBE_VIDEO_PATH_RE = /^\/v\/(\d+(?:t\d+)?)(?:\/|$)/;
/*
 * Blocks that render video themselves. The auto-block pattern matches the
 * links inside them as readily as a link in ordinary content, and link blocks
 * load first, so the video block has to recognise a link that is not its own.
 */
const VIDEO_OWNING_BLOCKS = '.video, .usage';
const SIZE_CLASSES = new Set(['small', 'medium', 'large']);
/* The design table only defines these three, so an unsized video takes the
   widest rather than filling whatever happens to contain it. */
const DEFAULT_SIZE_CLASS = 'large';
const ASPECT_CLASSES = new Set(['aspect-16-9', 'aspect-4-3', 'aspect-1-1', 'aspect-9-16']);
const DEFAULT_ASPECT_CLASS = 'aspect-16-9';
/** An authored ratio token, with or without the prefix: `16-9`, `aspect-4-3`. */
const ASPECT_TOKEN_RE = /^(?:aspect-)?\d+-\d+$/;

/** Reads authored text without screen-reader-only link hints. */
function textExcludingVisuallyHidden(node) {
  if (node.nodeType === Node.TEXT_NODE) { return node.textContent; }
  if (node.nodeType !== Node.ELEMENT_NODE) { return ''; }
  if (node.classList.contains('visually-hidden')) { return ''; }
  return [...node.childNodes].map(textExcludingVisuallyHidden).join('');
}

function toSafeHttpUrl(value) {
  if (!value) { return ''; }
  try {
    const url = new URL(value, window.location.href);
    if (url.protocol === 'http:' || url.protocol === 'https:') { return url.href; }
  } catch {
    /* not a URL */
  }
  return '';
}

/**
 * Extracts an 11-character YouTube video id from a URL.
 * Supports watch, youtu.be, embed, shorts, live, and `/v/` URLs.
 *
 * @param {string} href Candidate URL
 * @returns {string} Video id, or an empty string
 */
export function getYoutubeId(href) {
  if (!href) { return ''; }
  try {
    const url = new URL(href);
    const host = url.hostname.replace(/^www\./, '');
    let id = '';

    if (host === 'youtu.be') {
      [id] = url.pathname.split('/').filter(Boolean);
    } else if (YOUTUBE_HOSTS.includes(host)) {
      id = url.searchParams.get('v') || '';
      if (!id) {
        const parts = url.pathname.split('/').filter(Boolean);
        if (YOUTUBE_ID_PATHS.includes(parts[0])) { [, id] = parts; }
      }
    }

    return YOUTUBE_ID_RE.test(id) ? id : '';
  } catch {
    return '';
  }
}

/**
 * Extracts an Adobe Video Publishing Cloud id from a video.tv.adobe.com URL.
 * Supports `/v/{id}`, a trailing slash, extra path segments, and a query
 * string. The `t{n}` tracking suffix is kept, because it is part of a valid
 * embed URL rather than decoration on the id.
 *
 * @param {string} href Candidate URL
 * @returns {string} Video id such as `3503885` or `3477418t1`, or an empty string
 */
export function getAdobeVideoId(href) {
  if (!href) { return ''; }
  try {
    const url = new URL(href);
    if (!['http:', 'https:'].includes(url.protocol)) { return ''; }
    if (url.hostname.toLowerCase() !== ADOBE_VIDEO_HOST) { return ''; }
    return url.pathname.match(ADOBE_VIDEO_PATH_RE)?.[1] || '';
  } catch {
    return '';
  }
}

/**
 * Identifies the video provider and id for an authored URL.
 *
 * @param {string} href Candidate URL
 * @returns {{ provider: string, id: string, params: URLSearchParams }|null}
 * Provider, video id, and the author's query params; null when unsupported
 */
export function getVideoSource(href) {
  const youtubeId = getYoutubeId(href);
  if (youtubeId) { return { provider: 'youtube', id: youtubeId, params: new URLSearchParams() }; }
  const adobeId = getAdobeVideoId(href);
  if (adobeId) { return { provider: 'adobe', id: adobeId, params: new URL(href).searchParams }; }
  return null;
}

/**
 * YouTube thumbnail URL for a video id.
 *
 * @param {string} id YouTube video id
 * @param {'maxresdefault'|'hqdefault'} [quality] Thumbnail size
 * @returns {string}
 */
function youtubePosterUrl(id, quality = 'maxresdefault') {
  return `https://img.youtube.com/vi/${encodeURIComponent(id)}/${quality}.jpg`;
}

/**
 * Poster image served by the YouTube image CDN.
 *
 * @param {string} id YouTube video id
 * @returns {HTMLImageElement}
 */
function buildYoutubePoster(id) {
  const img = document.createElement('img');
  img.src = youtubePosterUrl(id);
  img.alt = '';
  img.width = 1280;
  img.height = 720;
  img.decoding = 'async';
  img.loading = 'lazy';

  // Not every video has a maxres thumbnail. A missing one either fails
  // outright or returns a tiny grey placeholder, so check both.
  let fallbackApplied = false;
  const useHqDefault = () => {
    if (fallbackApplied) { return; }
    fallbackApplied = true;
    img.src = youtubePosterUrl(id, 'hqdefault');
  };

  img.addEventListener('error', useHqDefault);
  img.addEventListener('load', () => {
    if (img.naturalWidth <= YOUTUBE_POSTER_PLACEHOLDER_WIDTH) { useHqDefault(); }
  });

  return img;
}

/**
 * Adobe Video Publishing Cloud poster. The `format=jpeg` frame is small, so it
 * shows first and is replaced by the oEmbed thumbnail when one is available.
 *
 * @param {string} id Adobe video id
 * @returns {HTMLImageElement}
 */
function buildAdobePoster(id) {
  const img = document.createElement('img');
  img.src = `${ADOBE_VIDEO_ORIGIN}/v/${encodeURIComponent(id)}?format=jpeg`;
  img.alt = '';
  img.width = 1280;
  img.height = 720;
  img.decoding = 'async';
  img.loading = 'lazy';
  return img;
}

/**
 * Adobe oEmbed thumbnail URL, accepted only when it is an https image on the
 * Adobe video image CDN. The payload is third-party data, so the host is
 * checked rather than trusted.
 *
 * @param {unknown} value Candidate thumbnail URL from oEmbed
 * @returns {string}
 */
function getAdobeThumbnailUrl(value) {
  if (typeof value !== 'string') { return ''; }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === ADOBE_POSTER_HOST ? url.href : '';
  } catch {
    return '';
  }
}

/** Per-provider poster builder and player settings. */
const PROVIDERS = {
  youtube: {
    buildPoster: buildYoutubePoster,
    embedSrc(id) {
      // TODO: Preserve supported authored YouTube parameters, such as start and end.
      const params = new URLSearchParams({ rel: '0', cc_load_policy: '1', autoplay: '1' });
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${params}`;
    },
    allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen',
    oembedUrl(id) {
      const url = new URL('https://www.youtube.com/oembed');
      url.searchParams.set('format', 'json');
      url.searchParams.set('url', `https://www.youtube.com/watch?v=${id}`);
      return url;
    },
  },
  adobe: {
    buildPoster: buildAdobePoster,
    embedSrc(id, authorParams) {
      // Keep authored player options such as `t` and `learn`; always autoplay,
      // since the viewer reached the player by pressing play.
      const params = new URLSearchParams(authorParams);
      if (!params.has('hidetitle')) { params.set('hidetitle', '1'); }
      if (!params.has('captions')) { params.set('captions', '1'); }
      params.set('autoplay', '1');
      return `${ADOBE_VIDEO_ORIGIN}/v/${encodeURIComponent(id)}/?${params}`;
    },
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    oembedUrl(id) {
      const url = new URL(`${ADOBE_VIDEO_ORIGIN}/oembed`);
      url.searchParams.set('format', 'json');
      url.searchParams.set('url', `${ADOBE_VIDEO_ORIGIN}/v/${id}/`);
      return url;
    },
    // The default frame is too small to use as a poster on its own.
    upgradesPoster: true,
  },
};

/**
 * Fetches public oEmbed metadata. Returns empty fields on network or payload
 * failure, so the play control and poster keep their fallbacks.
 *
 * @param {URL} url oEmbed endpoint URL
 * @returns {Promise<{ title: string, thumbnailUrl: unknown }>}
 */
async function fetchOembed(url) {
  const empty = { title: '', thumbnailUrl: '' };
  try {
    const resp = await window.fetch(url);
    if (!resp.ok) { return empty; }
    const payload = await resp.json();
    return {
      title: typeof payload.title === 'string' ? payload.title.replace(/\s+/g, ' ').trim() : '',
      thumbnailUrl: payload.thumbnail_url,
    };
  } catch {
    return empty;
  }
}

/**
 * Whether `el` is the only content of `parent`, ignoring whitespace.
 *
 * @param {Element} parent Candidate wrapper
 * @param {Element} el The element it may wrap
 * @returns {boolean}
 */
function holdsOnly(parent, el) {
  return [...parent.childNodes].every((node) => node === el
    || (node.nodeType === Node.TEXT_NODE && !node.textContent.trim()));
}

/**
 * The element that stands in for the media in the authored flow: the
 * paragraph wrapping the link, when it wraps nothing else.
 *
 * @param {Element} media The authored link or media element
 * @returns {Element}
 */
function getMediaContainer(media) {
  const parent = media.parentElement;
  return parent?.matches('p') && holdsOnly(parent, media) ? parent : media;
}

/**
 * Builds the play label for an embedded provider, which names itself by id
 * until oEmbed supplies a title.
 *
 * @param {string} title Resolved video title, empty when the author wrote none
 * @param {string} [id] Provider video id
 * @returns {string}
 */
function toPlayLabel(title, id) {
  if (title) { return `${DEFAULT_PLAY_LABEL}: ${title}`; }
  return id ? `${DEFAULT_PLAY_LABEL} ${id}` : DEFAULT_PLAY_LABEL;
}

/**
 * Reads a link-triggered instance, where the anchor is the whole contract.
 *
 * @param {HTMLAnchorElement} a The auto-blocked anchor
 * @returns {object} Authored media, title, and provider source
 */
function getLinkData(a) {
  const { href } = a;
  const title = getVideoTitle(a, href);
  const source = getVideoSource(href);
  return {
    href,
    source,
    title,
    isMp4: isVideoFile(href),
    playLabel: toPlayLabel(title, source?.id),
    hasCustomPlayLabel: Boolean(title),
    poster: a.querySelector('img')?.getAttribute('src'),
    posterMedia: null,
    captionNodes: [],
  };
}

/**
 * Reads a block-authored instance. The first cell holds the media link, and
 * whatever the author put after it becomes the caption, the same shape the
 * `columns` block reads.
 *
 * @param {Element} block The video block
 * @returns {object} Authored media, title, provider source, and caption nodes
 */
function getBlockData(block) {
  const cell = block.querySelector(':scope > div > div') ?? block;
  const link = cell.querySelector('a[href]');
  const href = link?.href || toSafeHttpUrl(textExcludingVisuallyHidden(cell).trim());
  const title = getVideoTitle(link, href);
  const source = getVideoSource(href);

  // Everything after the media is the caption.
  const captionNodes = [];
  const container = link ? getMediaContainer(link) : null;
  for (let node = container?.nextSibling; node; node = node.nextSibling) {
    captionNodes.push(node);
  }

  return {
    href,
    source,
    title,
    isMp4: isVideoFile(href),
    playLabel: toPlayLabel(title, source?.id),
    hasCustomPlayLabel: Boolean(title),
    poster: link?.querySelector('img')?.getAttribute('src'),
    posterMedia: link?.querySelector('picture') || link?.querySelector('img') || null,
    captionNodes,
  };
}

/**
 * Visually hidden live region used to announce the player load.
 *
 * @returns {HTMLParagraphElement}
 */
function buildStatus() {
  const status = document.createElement('p');
  status.className = 'visually-hidden';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  return status;
}

/**
 * Iframe title derived from the play control's name.
 *
 * @param {string} playLabel Button accessible name
 * @returns {string}
 */
function getPlayerTitle(playLabel) {
  return playLabel.replace(/^Play\s+(?:video:\s+)?/i, '').trim() || 'video';
}

/**
 * Replaces the poster with the provider's player and moves focus into it.
 * Only the stage is replaced, so a caption stays in the block.
 *
 * @param {Element} block The video block
 * @param {{ source: object, playLabel: string }} data Source and button label
 */
function loadEmbed(block, { source, playLabel }) {
  const provider = PROVIDERS[source.provider];

  const iframe = document.createElement('iframe');
  iframe.src = provider.embedSrc(source.id, source.params);
  iframe.title = getPlayerTitle(playLabel);
  iframe.allow = provider.allow;

  const player = document.createElement('div');
  player.className = 'video-player';
  player.append(iframe);

  const status = block.querySelector('[role="status"]');
  if (status) { status.textContent = 'Video player loaded'; }

  block.querySelector('.video-stage').replaceChildren(player);
  // Focus the player so keyboard users land on the controls they just asked for.
  iframe.focus();
}

/**
 * Builds the poster facade and writes it into `block`.
 *
 * @param {object} data Authored video fields
 * @param {Element} block The video block
 */
function buildVideo(data, block) {
  const { source, posterMedia, hasCustomPlayLabel } = data;
  let { playLabel } = data;
  const provider = PROVIDERS[source.provider];
  const poster = posterMedia || provider.buildPoster(source.id);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'video-poster';
  button.setAttribute('aria-label', playLabel);

  // The image is decorative; the button label names the video.
  const media = document.createElement('span');
  media.className = 'video-media';
  media.setAttribute('aria-hidden', 'true');
  media.append(poster);

  // The same control a self-hosted video gets, from the shared stylesheet.
  const icon = document.createElement('span');
  icon.className = 'video-control-face';
  icon.setAttribute('aria-hidden', 'true');
  icon.append(buildIcon('playfilled', 'video-control-icon'));

  button.append(media, icon);
  revealControlOnFocus(button);
  button.addEventListener('click', () => loadEmbed(block, { source, playLabel }));

  const stage = document.createElement('div');
  stage.className = 'video-stage';
  stage.append(button);

  block.replaceChildren(stage, buildStatus());

  // Ask the provider for metadata only when something is still missing: a name
  // the author did not write, or a poster this provider serves too small.
  const canUpgradePoster = Boolean(provider.upgradesPoster) && !posterMedia;
  if (hasCustomPlayLabel && !canUpgradePoster) { return; }

  observe(block, () => {
    if (!block.contains(button)) { return; }
    fetchOembed(provider.oembedUrl(source.id)).then(({ title, thumbnailUrl }) => {
      // The player may already have replaced the poster this describes.
      if (!block.contains(button)) { return; }
      if (title && !hasCustomPlayLabel) {
        playLabel = `${DEFAULT_PLAY_LABEL}: ${title}`;
        button.setAttribute('aria-label', playLabel);
      }
      const hiResPoster = canUpgradePoster && getAdobeThumbnailUrl(thumbnailUrl);
      if (hiResPoster) { poster.src = hiResPoster; }
    });
  });
}

/**
 * Swaps a link-triggered anchor for a block-level container, keeping the
 * classes the auto-block put on it. An anchor is inline and cannot hold the
 * player, so this is the one case where the block makes its own root.
 *
 * @param {HTMLAnchorElement} a The auto-blocked anchor
 * @returns {HTMLDivElement} The container that replaced it
 */
function replaceLink(a) {
  const container = document.createElement('div');
  container.className = a.className;
  const parent = a.parentElement;
  // Replace the whole paragraph when the link was its only content, so the
  // player is not left nested inside a <p>. Authored markup usually puts the
  // link on its own line, so ignore the whitespace around it.
  if (parent?.tagName === 'P' && holdsOnly(parent, a)) {
    parent.replaceWith(container);
  } else {
    a.replaceWith(container);
  }
  return container;
}

/**
 * Gives up on an instance that holds no playable video.
 *
 * An auto-blocked link is a guess made from its URL — a YouTube channel or
 * playlist matches the pattern as readily as a video does — so the link is
 * handed back rather than removed, and the reader keeps the author's words.
 * An authored block asked for a video explicitly, so it goes rather than
 * render an empty frame.
 *
 * @param {Element} el The authored anchor or block
 * @param {string} [href] Authored URL, if any
 */
function discard(el, href) {
  const subject = `Video block: no playable video${href ? ` for ${href}` : ''}.`;

  if (el.tagName === 'A') {
    getConfig()?.log?.(`${subject} Left the link as authored.`);
    el.classList.remove('video', 'auto-block');
    delete el.dataset.blockName;
    return;
  }

  getConfig()?.log?.(`${subject} Skipped rendering of the block.`);
  const parent = el.parentElement;
  el.remove();
  if (!parent || parent.children.length || parent.textContent.trim()) { return; }
  if (parent.tagName === 'P' || parent.classList.contains('block-content')) { parent.remove(); }
}

/**
 * Aspect class for an authored ratio token. Tolerates any separator and an
 * existing prefix, and checks the result against the supported ratios so a
 * typo falls back to widescreen rather than matching no rule at all.
 *
 * @param {string} [value] Authored ratio token
 * @returns {string}
 */
function toAspectClass(value) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^aspect-/, '')
    .replace(/[^0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const className = `aspect-${slug}`;
  return ASPECT_CLASSES.has(className) ? className : DEFAULT_ASPECT_CLASS;
}

/**
 * Gives the block a size when the author did not choose one. Width and ratio
 * are one scale: without a size there is no width for the ratio to work
 * from, and the video fills whatever contains it.
 *
 * @param {Element} block The video block
 */
function applySize(block) {
  if ([...block.classList].some((name) => SIZE_CLASSES.has(name))) { return; }
  block.classList.add(DEFAULT_SIZE_CLASS);
}

/**
 * Swaps the authored ratio token for the class the stylesheet matches. A CSS
 * selector cannot start with a digit, so `16-9` has to become `aspect-16-9`.
 *
 * @param {Element} block The video block
 */
function applyAspect(block) {
  const token = [...block.classList].find((name) => ASPECT_TOKEN_RE.test(name));
  if (token) { block.classList.remove(token); }
  block.classList.add(toAspectClass(token));
}

/**
 * Groups the player with the authored caption. Without a caption the stage
 * stands on its own, so no figure is introduced.
 *
 * @param {Element} block The video block
 * @param {Node[]} captionNodes Authored nodes that followed the media
 */
function applyCaption(block, captionNodes) {
  const stage = block.querySelector('.video-stage');
  if (!stage || !captionNodes.some((node) => node.nodeType === Node.ELEMENT_NODE
    || node.textContent.trim())) {
    return;
  }

  const figure = document.createElement('figure');
  figure.className = 'video-figure';
  const caption = document.createElement('figcaption');
  caption.className = 'video-caption';
  caption.append(...captionNodes);

  stage.replaceWith(figure);
  figure.append(stage, caption);
}

/**
 * Decorates a video instance. A self-hosted MP4 becomes a native player with
 * a single play/pause control; a YouTube or Adobe Video Publishing Cloud URL
 * becomes a poster that swaps in the provider's player when activated. The
 * URL can be link authored, through the `video` entry in `linkBlocks`, or
 * authored in a block with a caption after it. Unplayable URLs are skipped.
 *
 * @param {Element} el The authored anchor or block element
 */
export default async function init(el) {
  const isLink = el.tagName === 'A';
  // Hero decorates the last row as foreground and the preceding row as background.
  const heroBackground = isLink ? el.closest('.hero > div:nth-last-of-type(2)') : null;
  const heroVideo = heroBackground?.querySelector('picture')?.closest('a[href*=".mp4"]');

  // Step aside when a block already owns this link: it is that block's
  // content, and consuming it here would leave the block with nothing to read.
  if (isLink && (el.parentElement?.closest(VIDEO_OWNING_BLOCKS) || el === heroVideo)) {
    el.classList.remove('video', 'auto-block');
    delete el.dataset.blockName;
    return;
  }

  const data = isLink ? getLinkData(el) : getBlockData(el);
  if (!data.isMp4 && !data.source) {
    discard(el, data.href);
    return;
  }

  // Before building: the control's background transitions, so rules that
  // arrive afterwards fade it in instead of showing it with the poster.
  await loadPlayerStyles();

  const block = isLink ? replaceLink(el) : el;
  applySize(block);
  applyAspect(block);

  if (data.isMp4) {
    block.replaceChildren(buildVideoPlayer({
      src: data.href,
      poster: data.poster,
      title: data.title,
    }));
  } else {
    buildVideo(data, block);
  }

  applyCaption(block, data.captionNodes);
}
