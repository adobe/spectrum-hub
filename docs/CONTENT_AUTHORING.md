# Content authoring

This guide explains how authored content becomes Spectrum Hub pages and which
page-level controls affect the browser runtime. It is written for code
contributors who need to reproduce authored markup, debug a page, or coordinate
with content authors.

## Content and code are separate

Most page copy and block tables do not live in this Git repository. Authors edit
documents through the AEM/DA authoring environment. EDS converts those documents
into HTML and exposes preview and published versions.

The repository provides:

- block implementations and styles
- document decoration and page lifecycle code
- global assets and head markup
- authoring and preview tools
- query-index configuration
- edge filtering for private content

When a problem appears on one page, first determine whether it comes from the
authored document, a shared fragment, metadata, generated EDS markup, or
repository code.

## Author contribution workflow

Content authors work in Document Authoring (DA), not directly in this
repository. DA access and publish permissions are managed separately from
GitHub access.

Use DA for:

- page copy, headings, links, and media
- existing block rows and cells
- page metadata
- shared fragments

Use the GitHub engineering workflow when the change requires:

- a new block or new block behavior
- JavaScript or CSS changes
- a new metadata value or interpretation
- changes to generated data, tools, integrations, or edge behavior

For a content-only change:

1. Open the page or fragment in the Spectrum Hub DA workspace.
2. Edit the content, existing block structure, or metadata.
3. Preview the page and verify the combined content and code.
4. Check shared fragments on more than one consuming page.
5. Use the Sidekick or DA publish action when the change is approved.
6. Verify the published AEM page and the public production URL when applicable.

A content-only change does not require a Git branch or pull request. If the
existing authored structures cannot express the requested experience, record
the page URL, desired behavior, and representative content for an engineer
rather than inventing unsupported markup.

See the [author workflow in the contribution guide](../CONTRIBUTING.md#author-workflow)
for the shorter task checklist.

## Environments

| Environment | Typical use |
| --- | --- |
| `http://localhost:3000` | Local code served by `aem up`, with content proxied from the linked preview source |
| `https://preview.spectrum.adobe.com/` | Preview site through CloudFront and Lambda. Requires the Adobe VPN |
| `https://spectrum.adobe.com/` | Public production site through CloudFront and Lambda |

Run the local site with:

```bash
npm ci
npx aem up
```

Local traffic does not reproduce every production edge behavior. `localhost` will emulate an authenticated user's experience,
and may render both "private" and "public" content (i.e. duplicate links).
Use a production-like host when validating session cookies, CloudFront caching, or Lambda filtering.

## Page structure

EDS delivers page content inside `<main>`. Direct child `<div>` elements become
sections.

### EDS markup conversion

Edge Delivery Services converts an authored document in DA to plain HTML, accessible at
`<page>.plain.html`. A heading and a `columns` table authored on `/content/voice-and-tone`
arrive as an anonymous section wrapping a heading and nested `div` markup:

```html
<div>
  <h1 id="voice-and-tone">Voice and tone</h1>
  <div class="columns">
    <div>
      <div>Just as products should look and act consistently, they should also speak consistently.</div>
    </div>
  </div>
</div>
```

Nothing is grouped or classed yet. The section is a bare `div`, and the block is
identifiable only by the first class on its own `div`.

During `loadArea()`, Spectrum Hub:

1. removes empty sections
2. decorates pictures
3. groups non-`div` content under `.default-content`
4. groups block `div` elements under `.block-content`
5. identifies blocks from their first class
6. loads sections in document order

An authored block table becomes nested `div` markup in row → cell → content
shape. Blocks should read that raw structure in `init(el)` rather than expecting
their final decorated output.

The same section after `loadArea()` and the block's own `init(el)` have run:

```html
<div class="section">
  <div class="default-content">
    <h1 id="voice-and-tone" tabindex="-1" class="page-nav-target">Voice and tone</h1>
  </div>
  <div class="block-content">
    <div class="columns" data-block-name="columns">
      <div class="row row-1">
        <div class="col col-1">Just as products should look and act consistently, they should also speak consistently.</div>
      </div>
    </div>
  </div>
</div>
```

Three different owners touched that markup:

- `loadArea()` added `.section`, then split the section's children into
`.default-content` (the heading) and `.block-content` (the block `div`). Grouping
follows document order and opens a new group each time the child type changes between
`div` and non-`div`, so one section can hold several groups of each kind.
- `loadBlock()` read `columns` as the first class and recorded it as `data-block-name`.
Any remaining classes are variants and do not affect module resolution.
- `blocks/columns/columns.js` added `row`/`row-N` and `col`/`col-N` inside the block.
Only the owning block adds that layer, so do not expect it in another block's markup.

The `tabindex` and `page-nav-target` on the heading come from the `page-nav` block rather
than from section decoration.

## Component status

In a `component-status` table, put each resource in its own cell. Use the
resource's descriptive text as the link text. For an unavailable resource,
provide plain text instead.

```html
<div class="component-status">
  <div>
    <div><a href="https://www.figma.com/design/example">iOS Figma: Menu</a></div>
    <div><a href="https://github.com/OneAdobe/spectrum-ios/tree/main/Sources/SpectrumComponents/Menu">iOS GitHub repo: Menu</a></div>
    <div>Android Code not available</div>
    <div>Android Design Not available</div>
  </div>
</div>
```

Each cell becomes one status pill, in authored order across rows. Do not split
a label and its URL into separate cells. Existing two-cell label/URL rows must
be converted to this format.

Authored content is rendered as provided, including formatting, links, and
optional icons. No particular words or status labels are required, and the block
does not add icons or infer availability. Each pill receives
`data-status="authored"` and `data-kind="authored"`.

Links also supply page-nav actions with the author's content and link attributes.
The block does not add a new-tab target or replace an authored accessible label.
Links must use HTTP(S); invalid cells are logged and omitted.

Use explicit block or section audience settings to restrict visibility.
Authored labels such as "Design" or "Figma" do not trigger automatic filtering.
Leave the block empty to use automatic, route-derived statuses and icons instead.

On pages with `template: component`, all authored status blocks move into the
page hero below its description, in authoring order. This includes blocks loaded
from fragments. Explicit block and section audience settings remain in effect.
On other pages, authored status blocks stay where they are placed.

## Page metadata

Metadata is authored with the page and delivered as `<meta>` elements. The
runtime reads these keys:

| Metadata | Effect |
| --- | --- |
| `template` | `component` enables the automatic component page hero and breadcrumbs. `marketing` collapses the persistent navigation behavior and skips page-nav loading. |
| `hero` | `auto` moves the page `<h1>` into an automatic `page-hero` block. |
| `breadcrumbs` | Any non-empty value enables automatic breadcrumbs; `off` explicitly disables them. Component pages enable breadcrumbs by default. |
| `description` | Supplies the description shown by `page-hero` on component pages. |
| `header` | Selects the header class/path convention; `off` removes the header. |
| `header-path` | Overrides the default `/fragments/nav/header` source used by the header block. |
| `footer` | Selects the footer fragment; `off` disables the footer. |
| `sitenav` | `off` prevents sitenav loading. |
| `pagenav` | `off` prevents page-nav loading. Marketing pages skip page-nav regardless. |
| `locale` | Overrides locale-prefix detection and document language configuration. |
| `favicon` | Selects the favicon name loaded after page content. |
| `light-bg` | Background image used for the light color scheme. |
| `dark-bg` | Background image used for the dark color scheme. |
| `audience` | Used by the production edge to classify private pages. |
| `card-title` | A card-grid-item's display title. |
| `card-description` | A card-grid-item's description. |
| `card-steward` | The person shepherding a certain pattern. |
| `card-design-resources` | Internal Adobe links to design resources for a particular pattern. |
| `card-contact` | Internal Adobe Slack channels or support routes. |
| `card-image` | A card-grid-item's image. |
| `card-subject` | A card-grid-item's subject. |
| `card-team` | The team who owns a certain pattern. |
| `card-category` | A card-grid-item's category. |

Metadata values are strings. Check the consuming code before inventing a new
value or assuming a truthy value has special semantics.

## Automatic page composition

Page-type behavior is implemented through the `metadata` spreadsheet in DA and the
owners below, rather than a `templates/` registry:

- `scripts/scripts.js` creates automatic page heroes and breadcrumbs.
- `page-hero` creates the component status block for component pages.
- `ak.js` loads sitenav and page-nav according to metadata.
- header and footer blocks load their configured fragments.

Keep new block-specific composition in the closest owning block. Reserve
`scripts.js` for page setup that is genuinely universal.

## Fragments

Fragments are separately authored documents reused across pages. A fragment
link becomes a `fragment` block, which fetches the fragment HTML, inserts its
content, and runs `loadArea()` so nested sections and blocks receive the normal
decoration lifecycle.

Site-wide navigation uses conventional fragment paths in DA:

- `/fragments/nav/header`
- `/fragments/nav/footer`
- `/fragments/nav/site-nav`

Header and footer paths can be overridden through metadata. When debugging a
fragment, test both the fragment document and a consuming page because nested
decoration and surrounding styles can change the result.

## Link-triggered blocks

`scripts/scripts.js` converts links containing known URL patterns into blocks:

| Link pattern | Block |
| --- | --- |
| `/tools/widgets/action-button` | `action-button` |
| `/tools/widgets/search-bar` | `search` |
| `/tools/widgets/profile` | `profile` |
| `/fragments/` | `fragment` |
| A link ending in `.mp4` | `video` |
| `https://www.youtube` | `video` |
| `https://youtu.be` | `video` |
| `https://video.tv.adobe.com` | `video` |

The first class added to the link becomes the block name. Add a new pattern only
for a link-driven feature; ordinary authored blocks need no registry entry.

## Videos

A video link on its own line becomes a `video` block. The block shows a poster
with a play button and loads the video only when a reader activates it, so a
page with a video costs no more than a page with an image until someone
presses play.

Three sources work:

| Source | Link to paste |
| --- | --- |
| A video uploaded to DA | The MP4's own URL, such as `/media/motion/button-bounce.mp4` |
| YouTube | A watch, share, embed, or shorts URL |
| Adobe Video Publishing Cloud | The video's page URL, such as `https://video.tv.adobe.com/v/3503885/` |

An uploaded MP4 plays in a player this site draws itself: one play/pause
button in the lower right, and no scrubber, quality menu, or fullscreen
button. It is paused until a reader presses play, and plays through once.
YouTube and Adobe links hand off to that provider's own player instead.

### Naming the video

Give the link text that names the video, because that text becomes the play
button's label — what a screen reader announces. Write it as a phrase rather
than a filename:

> [Panel settles with a soft ease-out](/media/motion/panel-ease.mp4)

When the link wraps an image instead of text, the image's alt text names the
video. A link with neither leaves the button named only "Play video", so
always provide one.

### Captions and posters

Anything written after the link becomes a caption below the video, styled to
match image captions:

> [Panel settles with a soft ease-out](/media/motion/panel-ease.mp4)
>
> The panel settles rather than stopping abruptly.

To choose the still shown before playback, link the image to the video rather
than writing link text. Without one, an uploaded video shows its first frame
and a provider video shows the provider's thumbnail.

### Size and shape

Add options in the block header, for example `video (medium, 16-9)`:

| Option | Effect |
| --- | --- |
| `small`, `medium`, `large` | Caps the width at 316px, 799px, or 1500px, matching the `columns` scale; `large` is used when nothing is given |
| `16-9`, `4-3`, `1-1`, `9-16` | Sets the shape; `16-9` is used when nothing is given |

The two work together rather than separately: the size sets the width, and
the shape works out the height from it.

| Shape | `large` | `medium` | `small` |
| --- | --- | --- | --- |
| `16-9` widescreen | 1500 x 844 | 799 x 449 | 316 x 178 |
| `1-1` square | 1500 x 1500 | 799 x 799 | 316 x 316 |
| `4-3` taller landscape | 1500 x 1125 | 799 x 599 | 316 x 237 |
| `9-16` portrait | 1500 x 2667 | 799 x 1420 | 316 x 562 |

Those are the sizes on a screen wide enough for them. The video shrinks to
fit a narrower screen, keeping its shape, and the play button moves closer to
the corner as it does: 16px in from the edges below 450px wide, 24px up to
900px, and 32px above that. A `small` video is always in the first band.

Export a video at the shape it will be shown in. The sizes above are display
sizes, and an H.264 export needs even-numbered dimensions, so they will not
always match exactly.

An authored `video` block whose URL holds no playable video is left out of the
page rather than rendered broken. A link that was turned into a video only
because of its URL stays on the page as an ordinary link, so pasting a YouTube
channel or playlist does not make it disappear.

### Videos in a usage comparison

A `usage` panel renders a video the same way. Link the video in the panel's
media cell, in place of an image, and the panel keeps its recommended or not
recommended indicator and its caption:

> | usage | |
> | --- | --- |
> | [Panel settles softly](/media/motion/settle.mp4) | [Panel snaps shut](/media/motion/snap.mp4) |
> | Let the panel settle into place. | Do not snap the panel shut. |
> | :icon-docheck: | :icon-dontcross: |

Panels frame their video 16:9. Only an uploaded video works here; a YouTube or
Adobe link in a usage panel stays an ordinary link.

## Audience-aware content

Whole blocks can carry `audience-public` or `audience-private` classes. In
production, the Lambda removes content the viewer cannot access before the
response is delivered. The browser repeats the decision wherever the Lambda is
bypassed, including local development.

Pages can also be removed from navigation if desired by adding the `audience: private` row to a page's `metadata` block.

Off the CDN, preview and local authoring show the private variant and remove the
public variant. Do not treat local visibility as proof that anonymous production
visitors can see the same content.

The `banner` block also supports paired public/private rows and resolves them
with the same audience rules.

## Authoring and preview tools

Non-production pages load the AEM sidekick integration after page
content. Useful query parameters include:

| Parameter | Effect |
| --- | --- |
| `?dapreview=on` | Loads DA live preview support from `da.live` |
| `?dapreview=local` | Loads DA preview support from `localhost:3000` |
| `?dapreview=<ref>` | Loads a named DA preview deployment |
| `?quick-edit=on` | Loads Quick Edit from `da.live` |
| `?quick-edit=local` | Loads local Quick Edit from port `6456` |
| `?quick-edit=<ref>` | Loads a named Quick Edit deployment |

These tools are authoring aids, not production application behavior.

## Preview and publish checklist

Before treating a content-related code change as complete:

1. Confirm the authored block shape matches what the block reads.
2. Test a representative page through `aem up`.
3. Check the branch preview URL.
4. Test light and dark schemes when the page uses scheme-aware media.
5. Test anonymous and authorized variants for audience-gated content.
6. Confirm shared fragments still work on more than one consuming page.
7. Run the relevant block and accessibility tests described in [Tests](./TESTS.md).

## Related guides

- [Architecture](./ARCHITECTURE.md)
- [Blocks](./BLOCKS.md)
- [Styles](./STYLES.md)
- [Tools](./TOOLS.md)
