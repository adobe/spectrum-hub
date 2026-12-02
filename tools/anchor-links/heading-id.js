import normalizeHeadingId from '../../scripts/utils/heading-id.js';

export function normalizeHeadingText(text) {
  return text.replace(/:size-[a-z0-9]+:/gi, ' ').replace(/\s+/g, ' ').trim();
}

export default function toHeadingId(text) {
  const slug = normalizeHeadingText(text)
    .toLowerCase()
    .replace(/[^0-9a-z]/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalizeHeadingId(slug);
}
