# Video Player MVP Plan

> **For agentic workers:** REQUIRED SUB-SKILL: load
> `.ai/skills/test-driven-development/SKILL.md` and follow red-green-refactor
> for every task in this plan. `.ai/skills/create-new-block/SKILL.md` governs
> block structure and `.ai/skills/stylesheet-conventions/SKILL.md` governs the
> CSS. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Give the Motion Guidelines pages a native MP4 player with a single
unobtrusive play/pause control, in time for the December 16 Spectrum Hub
release (submission December 9).

**Supersedes:** the MVP scope of
[`2026-11-17-video-block-migration.md`](./2026-11-17-video-block-migration.md),
which built a facade over third-party iframe embeds. That work stays in the
repository — YouTube and Adobe Video Publishing Cloud remain possible for later
versions — but it is not what the Motion Guidelines pages use.

**Design source:** the Video component spec (anatomy and states, control
specifications, player sizes and spacing, accessibility) and the Product Equity
review notes of the same date.

**TDD:** No exception is approved for this plan. Every task adds production
code and begins with a failing test. Per `AGENTS.md`, an unattended agent must
not approve its own TDD exception; stop and ask if a step appears to need one.

**Commit policy:** Ask before committing. Do not push, and do not open a pull
request without a direct request.

## Why this is not a change to the existing block

The shipped block wraps a provider iframe. An iframe cannot host the control
this spec describes: the player's own chrome cannot be replaced, its scrubber,
quality menu, and fullscreen button cannot be hidden, its duration cannot be
read, and it cannot be paused by a button outside it. The spec therefore needs
a native `<video>` with no `controls` attribute and a control this repository
draws itself.

## Decisions

| Decision | Choice | Source |
| --- | --- | --- |
| First-version hosting | MP4 uploaded directly to DA | Stated requirement |
| YouTube and Adobe VPC | Kept, not used by Motion Guidelines | Possible for later versions |
| Authoring contract | Author-first and positional, like `columns` and `usage` | Stated requirement; the key/value rows came from the adobe-labs original |
| Transcript row | Dropped | Follows the key/value rows out; Product Equity deferred the caption-for-assistive-technology approach |
| Do and don't indicators | Taught to `usage`, not added to `video` | Stated requirement: one block owns comparison panels |
| Player code | Shared module in `scripts/utils/`, used by both blocks | No cross-block imports exist in this repository |
| Sizes | `small`, `medium`, `large`, following the `columns` scale | "Core blocks" means the design language, which is `columns` |
| Ratios | Authored as `16-9`, normalized to `aspect-16-9` | Height is a ratio; follows `toAspectClass` in adobe-labs-website `content-grid` |
| Control inset | 16 / 24 / 32 px by size | The spec image, not the 40 px in the review prose |
| Play and pause icons | Fetched from DA, not committed to this repository | Stated requirement |

## Architecture

```
scripts/utils/video-player.js    buildVideoPlayer({ src, poster, title, loop })
styles/video-player.css          loaded on first use through loadStyle()
```

`loadStyle` is already exported from `scripts/ak.js`, so the stylesheet loads
only on a page that actually has a video. `blocks/video/video.js` and
`blocks/usage/usage.js` both call the builder; neither imports the other.

The player the builder returns:

```html
<div class="video-stage">
  <video playsinline preload="metadata" poster="…"></video>
  <button type="button" class="video-control" aria-label="Play {title}">…</button>
</div>
```

No `controls` attribute, which is what hides the scrubber, quality menu, and
fullscreen button. The button toggles its label between `Play {title}` and
`Pause {title}`, and keeps focus across activation.

The title comes from the link text, which is what author-first authoring makes
available: `<a href="…mp4">Button opens with a bounce</a>`. This is also where
the video naming convention lands, rather than in a filename.

`blocks/hero/hero.js` already reads `a[href*=".mp4"]`, so the DA upload shape
is established. `usage.css` already applies a 32 px radius to panel media, so
the spec's corner radius is consistent with what is there.

## Sizing and ratios

`columns` carries two separate size systems, and only one of them is a width
scale:

| System | Selector | What it sets |
| --- | --- | --- |
| Grid spans | `.columns.small` and friends, above an 800px container | `--grid-column-span-image` in a 12-column grid, for text-beside-image rows |
| Pixel widths | `.columns.grid-layout.small` and friends | `--image-size`, a literal width |

The spec's S of 316px is already the second system's `small`. Its L of 1500px
is already `--se-grid-container-width` at its maximum. **Medium and large do
not exist in that pixel scale yet** — `grid-layout` defines only
`extra-small` at 80px and `small` at 316px. So the video block extends the
scale rather than reusing a finished one, and 799px for `medium` is a new
value in this repository.

The video block therefore sets `max-inline-size` per size class and applies
the ratio as `aspect-ratio`, so a large 16:9 player is at most 1500 x 844 but
shrinks intact on a phone.

Ratio classes need one piece of handling. Authors write `16-9`, so the raw
class is `16-9`, and a CSS selector cannot start with a digit without escaping
it as `.\31 6-9`. The block normalizes the authored token to `aspect-16-9`,
following `toAspectClass` in the adobe-labs-website `content-grid` block:

```js
const ASPECT_CLASSES = new Set(['aspect-16-9', 'aspect-4-3', 'aspect-1-1', 'aspect-9-16']);
const DEFAULT_ASPECT_CLASS = 'aspect-16-9';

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
```

Two properties of that helper matter here. It tolerates `-`, `:`, or `/` as the
separator and an already-prefixed value, so an author who writes `16:9` or
`aspect-16-9` still lands on the same class. And it checks the result against
an allowlist rather than trusting it, so a typo falls back to the default
instead of producing a class that silently matches nothing.

The one difference from `content-grid` is where the value comes from. There it
is an index field; here it is a class the author put in the block options, so
the block finds that token among its own classes before normalizing it.
Styles then read `&.aspect-16-9 { aspect-ratio: 16 / 9; }`.

## Phases

### 1. Shared player

- [x] Failing tests for `buildVideoPlayer`: paused on build, no `controls`
      attribute, label starts at `Play {title}`, activation plays and relabels
      to `Pause {title}`, a second activation pauses and relabels back, focus
      stays on the button, and `ended` returns the control to its play state.
- [x] Watch them fail.
- [x] Add `scripts/utils/video-player.js`.
- [x] Add `styles/video-player.css`: aspect-ratio stage, 32 px radius, the
      50 × 50 px control with a 20 × 20 px icon anchored to the bottom and
      right edges, the hover and on-press states, and the 2 px inset white
      focus ring.

### 2. Video block, re-shaped

- [x] Failing tests for positional authoring: an MP4 link becomes a player, a
      poster picture wrapped in that link becomes the `poster`, the link text
      becomes the accessible name, and content following the media becomes a
      `<figcaption>`.
- [x] Watch them fail.
- [x] Replace `getBlockData`'s key/value reading with positional reading, and
      remove the transcript disclosure and its styles.
- [x] Add the size classes (`small` 316px, `medium` 799px, `large` 1500px) as
      `max-inline-size`, and normalize the authored ratio token to
      `aspect-16-9` and friends. Cover all four ratios, a block with no ratio
      class, and an unrecognized value, which falls back to 16:9.
- [x] Keep the YouTube and Adobe providers working from the same positional
      link; delete only the key/value path.
- [x] Prune whichever `scripts/utils/cells.js` helpers are left unused.
      `blocks/video/video.js` is that module's only consumer, and
      `getAuthoredCells` goes with the key/value rows.

### 3. Usage renders video

- [x] Failing tests: a media cell holding an MP4 link renders a player rather
      than a bare link; the indicator badge, caption, and panel layout are
      unchanged; an image cell still renders an image.
- [x] Watch them fail.
- [x] Branch `buildPanel` on an MP4 link and call the shared builder.

### 4. Documentation and tests

- [x] Accessibility fixture and spec coverage for the shared player, the
      re-shaped video block, and a usage panel holding a video.
- [x] Update the `video` section of `docs/CONTENT_AUTHORING.md` for positional
      authoring, and note video support on `usage`.
- [x] Update `docs/BLOCKS.md`.

## Outcome

Phases 1 to 4 landed on 2026-12-01 across three commits. Two things differ
from the plan as written:

- **The shared module grew beyond `buildVideoPlayer`.** Teaching `usage` to
  render video needed the link reading that `video` had kept to itself, so
  `isVideoFile`, `getVideoTitle` and `buildPlayerFromLink` moved into
  `scripts/utils/video-player.js` and `video` now calls them too.
- **The player's accessibility spec covers the keyboard contract directly.**
  `test/a11y/video-player.spec.js` drives real `Tab`, `Enter` and `Space`
  against a canvas-backed media element, so the Product Equity interactions
  are verified rather than assumed.

Documentation was written alongside each phase rather than left to the end.

## Out of MVP

Duration pill, looping (including the proposed loop-three-times-then-stop
safety rule), multi-video flash-rate coordination, and the descriptive caption
exposed to assistive technologies. Each is either marked nice-to-have in the
spec or left unresolved by the Product Equity review.

## Dependencies outside this repository

These are the likeliest items to slip before December 9.

- **Tokens.** `transparent-static-black-750`, `transparent-static-black-800`,
  `transparent-static-white-1000`, and `animation-duration-100` are not in
  `styles/styles.css`. The stylesheet skill forbids hand-editing the generated
  token section, so these either arrive in a token drop or are defined locally
  on the player and replaced later.
- **Video naming convention.** The accessible name is authored link text, so
  the convention needs to be agreed before pages are written.
- **DA upload limit.** 36 MB per file, per the review notes.

## Resolved: fetching the control icons

The glyphs are uploaded as `s2-icon-playfilled-20-n.svg` and
`s2-icon-pausefilled-20-n.svg` and referenced as images from the site-wide
`/img/icons/` path. Three things decided the mechanism:

- **`<use href="...#icon">` does not work with these files.** Neither the new
  icons nor the icons already on the origin carry an `id`, so the fragment
  resolves to nothing and the control renders blank.
- **`getSvgRef` cannot be imported here.** `scripts/utils/svg.js` reads the
  config when it is imported, and the fixtures and tests that use the player
  set the config afterwards, so importing it breaks them at load.
- **Both glyphs are preloaded** with a `<link rel="preload" as="image">` on
  first use. Without it the pause glyph is still loading when the control
  swaps to it, and the button sits empty for a beat on the first press.

The glyphs are filled white in the file, which is the colour the spec asks
for, so `currentColor` does not reach them and `--video-control-color` drives
only the focus ring.
