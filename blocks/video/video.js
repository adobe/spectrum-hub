import { getConfig } from '../../scripts/ak.js';
import observe from '../../scripts/utils/observer.js';
import buildVideoPlayer, {
  loadPlayerStyles,
  getVideoTitle,
  isVideoFile,
} from '../../scripts/utils/video-player.js';

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'];
const YOUTUBE_ID_PATHS = ['embed', 'shorts', 'live', 'v'];
const ADOBE_VIDEO_ORIGIN = 'https://video.tv.adobe.com';
const ADOBE_VIDEO_HOST = 'video.tv.adobe.com';
/** Numeric id with an optional registered tracking suffix, e.g. 3477418t1. */
const ADOBE_VIDEO_PATH_RE = /^\/v\/(\d+(?:t\d+)?)(?:\/|$)/;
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

/** Per-provider player settings. */
const PROVIDERS = {
  youtube: {
    embedSrc(id) {
      // TODO: Preserve supported authored YouTube parameters, such as start and end.
      const params = new URLSearchParams({ rel: '0', cc_load_policy: '1', autoplay: '0' });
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
    embedSrc(id, authorParams) {
      // Preserve authored player options, but leave playback to the reader.
      const params = new URLSearchParams(authorParams);
      if (!params.has('hidetitle')) { params.set('hidetitle', '1'); }
      if (!params.has('captions')) { params.set('captions', '1'); }
      params.set('autoplay', '0');
      return `${ADOBE_VIDEO_ORIGIN}/v/${encodeURIComponent(id)}/?${params}`;
    },
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    oembedUrl(id) {
      const url = new URL(`${ADOBE_VIDEO_ORIGIN}/oembed`);
      url.searchParams.set('format', 'json');
      url.searchParams.set('url', `${ADOBE_VIDEO_ORIGIN}/v/${id}/`);
      return url;
    },
  },
};

/**
 * Fetches a public oEmbed title, retaining the fallback name on failure.
 *
 * @param {URL} url oEmbed endpoint URL
 * @returns {Promise<string>}
 */
async function fetchOembed(url) {
  try {
    const resp = await window.fetch(url);
    if (!resp.ok) { return ''; }
    const payload = await resp.json();
    return typeof payload.title === 'string' ? payload.title.replace(/\s+/g, ' ').trim() : '';
  } catch {
    return '';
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
    poster: a.querySelector('img')?.getAttribute('src'),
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
    poster: link?.querySelector('img')?.getAttribute('src'),
    captionNodes,
  };
}

/**
 * Renders the provider's own poster and controls in a lazy-loaded iframe.
 *
 * @param {object} data Authored video fields
 * @param {Element} block The video block
 */
function buildVideo({ source, title }, block) {
  const provider = PROVIDERS[source.provider];

  const iframe = document.createElement('iframe');
  iframe.src = provider.embedSrc(source.id, source.params);
  iframe.title = title || `video ${source.id}`;
  iframe.allow = provider.allow;
  iframe.loading = 'lazy';

  const player = document.createElement('div');
  player.className = 'video-player';
  player.append(iframe);

  const stage = document.createElement('div');
  stage.className = 'video-stage';
  stage.append(player);
  block.replaceChildren(stage);

  if (title) { return; }
  observe(block, () => {
    if (!block.contains(iframe)) { return; }
    fetchOembed(provider.oembedUrl(source.id)).then((providerTitle) => {
      if (providerTitle && block.contains(iframe)) {
        iframe.title = providerTitle;
      }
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
 * becomes a lazy-loaded iframe with the provider's own poster and controls. The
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
  if (isLink && (el.parentElement?.closest('.video') || el === heroVideo)) {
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
