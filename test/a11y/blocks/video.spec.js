import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../axe-test.js';
import { gotoBlock, formatViolations } from '../block-a11y.js';

// 1x1 transparent GIF, so the mocked poster still decodes as an image.
const PIXEL = Buffer.from(
  'R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
  'base64',
);

const block = {
  name: 'video',
  path: '/test/a11y/fixtures/video.html',
  // The block builds a poster facade; the player only appears after a click.
  readySelector: '.video-poster',
  routes: [
    // Keep CI off the YouTube image CDN and oEmbed endpoint.
    { url: 'https://img.youtube.com/**', contentType: 'image/gif', body: PIXEL },
    {
      url: 'https://www.youtube.com/oembed**',
      contentType: 'application/json',
      body: JSON.stringify({ title: 'Getting started with Author Kit' }),
    },
    {
      url: 'https://www.youtube-nocookie.com/**',
      contentType: 'text/html',
      body: '<html lang="en"><body></body></html>',
    },
    // Adobe Video Publishing Cloud: the poster frame, oEmbed, and the player.
    { url: /^https:\/\/video\.tv\.adobe\.com\/v\/[^/?]+\?format=jpeg$/, contentType: 'image/gif', body: PIXEL },
    {
      url: 'https://video.tv.adobe.com/oembed**',
      contentType: 'application/json',
      body: JSON.stringify({
        title: 'Spectrum 2 in five minutes',
        thumbnail_url: 'https://images-tv.adobe.com/mpcv3/1234/poster.jpg',
      }),
    },
    { url: 'https://images-tv.adobe.com/**', contentType: 'image/gif', body: PIXEL },
    {
      url: /^https:\/\/video\.tv\.adobe\.com\/v\/[^/?]+\/\?/,
      contentType: 'text/html',
      body: '<html lang="en"><body></body></html>',
    },
  ],
};

for (const { provider, selector } of [
  { provider: 'youtube.com', selector: '.section > .video' },
  { provider: 'video.tv.adobe.com', selector: '.adobe-authored .video' },
]) {
  test(`${block.name} block requests ${provider} metadata only once it becomes visible`, async ({ page }) => {
    const metadataRequests = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.hostname.endsWith(provider) && url.pathname === '/oembed') {
        metadataRequests.push(request.url());
      }
    });
    await gotoBlock(page, { ...block, path: `${block.path}?lazy-metadata` });
    // Let intersection notifications run before checking for unwanted requests.
    const nextPaint = () => page.evaluate(() => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    await nextPaint();
    expect(metadataRequests).toHaveLength(0);

    const poster = page.locator(`${selector} .video-poster`);
    await poster.scrollIntoViewIfNeeded();
    await expect.poll(() => metadataRequests.length).toBe(1);
    if (provider === 'youtube.com') {
      await expect(poster).toHaveAttribute('aria-label', 'Play video: Getting started with Author Kit');
    } else {
      await expect(poster.locator('.video-media img'))
        .toHaveAttribute('src', 'https://images-tv.adobe.com/mpcv3/1234/poster.jpg');
    }

    await page.evaluate(() => window.scrollTo(0, 0));
    await nextPaint();
    await poster.scrollIntoViewIfNeeded();
    await nextPaint();
    expect(metadataRequests).toHaveLength(1);
  });
}

test(`${block.name} block in light/default mode has no WCAG 2.2 AA violations`, async ({ page, makeAxeBuilder }) => {
  await gotoBlock(page, block);

  const results = await makeAxeBuilder()
    .disableRules(block.disableRules ?? [])
    .analyze();

  expect(results.violations, formatViolations(results.violations)).toHaveLength(0);
});

test(`${block.name} block matches its expected accessibility tree`, async ({ page }, testInfo) => {
  // Mobile Chrome also runs on the Chromium engine, so `browserName` alone can't isolate a
  // single run — check the project by name to actually run this once, not twice.
  test.skip(testInfo.project.name !== 'chromium', 'ARIA tree is browser/viewport-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  // The whole node is single quoted: a bare colon inside the button name
  // would otherwise read as a YAML mapping key.
  await expect(page.locator('.embedded .video')).toMatchAriaSnapshot(`
    - 'button "Play video: Author Kit in five minutes"'
  `);
});

test(`${block.name} block swaps the poster for a titled player on activation`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Player swap is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  await page.locator('.embedded .video-poster').press('Enter');

  const player = page.locator('.embedded .video-player iframe');
  await expect(player).toHaveAttribute('title', 'Author Kit in five minutes');
  await expect(player).toBeFocused();
  await expect(page.locator('.embedded [role="status"]')).toHaveText('Video player loaded');
});

test(`${block.name} block plays an Adobe Video Publishing Cloud video`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Provider wiring is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  const adobe = page.locator('.adobe-authored');
  await adobe.scrollIntoViewIfNeeded();
  // The oEmbed thumbnail replaces the small default frame.
  await expect(adobe.locator('.video-media img'))
    .toHaveAttribute('src', 'https://images-tv.adobe.com/mpcv3/1234/poster.jpg');

  await adobe.locator('.video-poster').click();

  const player = adobe.locator('.video-player iframe');
  await expect(player).toHaveAttribute('title', 'Spectrum 2 in five minutes');
  const src = new URL(await player.getAttribute('src'));
  expect(src.origin).toBe('https://video.tv.adobe.com');
  expect(src.searchParams.get('learn')).toBe('on');
  expect(src.searchParams.get('autoplay')).toBe('1');
});

test(`${block.name} block plays a self-hosted MP4 with its own control`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Player wiring is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  const clip = page.locator('.self-hosted');
  const control = clip.locator('.video-control');
  await expect(control).toHaveAttribute('aria-label', 'Play Panel settles with a soft ease-out');
  await expect(clip.locator('video')).toHaveJSProperty('paused', true);
  // No native chrome: the spec hides the scrubber, quality menu and fullscreen.
  await expect(clip.locator('video')).not.toHaveAttribute('controls', /.*/);
  await expect(clip.locator('figcaption')).toContainText('soft ease-out');
});

test(`${block.name} block auto-blocks an uploaded video and spares links that are not videos`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Auto-block wiring is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  // The .mp4 link became a player named by its link text.
  await expect(page.locator('#linked-mp4 .video-control'))
    .toHaveAttribute('aria-label', 'Play React Aria sizzle reel');

  // The channel link matched the YouTube pattern but holds no video, so it
  // stays on the page as an ordinary link rather than being removed.
  const survivor = page.locator('#not-a-video a');
  await expect(survivor).toHaveText('Adobe on YouTube');
  await expect(survivor).not.toHaveClass(/\bvideo\b/);
});

test(`${block.name} block keeps its size and ratio when the auto-block also matched the link`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Block ownership is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  const owned = page.locator('.owned-link .video');
  // One player, built by the block rather than by the link.
  await expect(owned.locator('.video-stage')).toHaveCount(1);
  await expect(owned).toHaveClass(/\blarge\b/);
  await expect(owned).toHaveClass(/\baspect-4-3\b/);

  const { maxWidth, ratio } = await owned.evaluate((el) => ({
    maxWidth: getComputedStyle(el).maxInlineSize,
    ratio: getComputedStyle(el.querySelector('.video-stage')).aspectRatio,
  }));
  expect(maxWidth).toBe('1500px');
  expect(ratio).toBe('4 / 3');
});

test(`${block.name} block draws the same control for an embedded video, centred on the poster`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Styling is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  // Read both so the embed facade cannot drift from the player it imitates.
  const measure = (selector) => page.locator(selector).evaluate((stage) => {
    // The visible circle. On a self-hosted video the button around it covers
    // the whole stage, so measuring the button would measure the stage.
    const control = stage.querySelector('.video-control-face');
    const glyph = control.querySelector('img');
    const stageBox = stage.getBoundingClientRect();
    const box = control.getBoundingClientRect();
    return {
      width: box.width,
      height: box.height,
      background: getComputedStyle(control).backgroundColor,
      glyphWidth: glyph.getBoundingClientRect().width,
      insetRight: Math.round(stageBox.x + stageBox.width - box.x - box.width),
      insetBottom: Math.round(stageBox.y + stageBox.height - box.y - box.height),
      offsetX: Math.round(box.x + box.width / 2 - stageBox.x - stageBox.width / 2),
      offsetY: Math.round(box.y + box.height / 2 - stageBox.y - stageBox.height / 2),
    };
  });

  const embedded = await measure('.embedded .video-stage');
  const selfHosted = await measure('.self-hosted .video-stage');

  expect(embedded.width).toBe(selfHosted.width);
  expect(embedded.height).toBe(selfHosted.height);
  expect(embedded.background).toBe(selfHosted.background);
  expect(embedded.glyphWidth).toBe(selfHosted.glyphWidth);

  // They are placed differently on purpose. The poster stands in for a
  // provider's player, which puts its play button in the middle; the corner
  // belongs to the control this project draws over its own video.
  expect(embedded.offsetX).toBe(0);
  expect(embedded.offsetY).toBe(0);

  // Anchored bottom right, equally on both edges. Which of the three insets
  // it gets depends on its rendered width, and
  // test/a11y/video-dimensions.spec.js owns that contract.
  expect(selfHosted.insetRight).toBe(selfHosted.insetBottom);
  expect([16, 24, 32]).toContain(selfHosted.insetRight);
});

test(`${block.name} block reveals keyboard focus on a tall provider facade`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Keyboard scrolling is checked at a desktop viewport');
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoBlock(page, block);

  const video = page.locator('.embedded .video');
  await video.evaluate((el) => {
    el.classList.replace('aspect-4-3', 'aspect-9-16');
    const before = document.createElement('a');
    before.href = '#not-a-video';
    before.textContent = 'Before the provider facade';
    el.before(before);
    before.focus();
    before.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  expect((await video.locator('.video-stage').boundingBox()).height).toBeGreaterThan(720);

  await page.keyboard.press('Tab');

  await expect(video.locator('.video-poster')).toBeFocused();
  const face = video.locator('.video-control-face');
  await expect(face).toBeInViewport({ ratio: 1 });
  await expect(face).toHaveCSS('outline-style', 'solid');
});

test(`${block.name} block in dark mode has no WCAG 2.2 AA violations`, async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark' });

  await gotoBlock(page, block);

  const results = await new AxeBuilder({ page })
    .withRules(['color-contrast'])
    .analyze();

  await testInfo.attach('accessibility-scan-results', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  });

  expect(results.violations, formatViolations(results.violations)).toHaveLength(0);
});
