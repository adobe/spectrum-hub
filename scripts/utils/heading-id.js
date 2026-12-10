export default function normalizeHeadingId(id) {
  return id
    .replace(/^size-[a-z0-9]+-/, '')
    .replace(/-size-[a-z0-9]+$/, '');
}

export function normalizeHeadingText(text) {
  return text.replace(/:size-[a-z0-9]+:/gi, ' ').replace(/\s+/g, ' ').trim();
}

export function toHeadingId(text) {
  const slug = normalizeHeadingText(text)
    .toLowerCase()
    .replace(/[^0-9a-z]/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalizeHeadingId(slug);
}
