import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../axe-test.js';
import { gotoBlock, formatViolations } from '../block-a11y.js';

const block = {
  name: 'video',
  path: '/test/a11y/fixtures/video.html',
  readySelector: '.video-player iframe',
  routes: [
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
    {
      url: 'https://video.tv.adobe.com/oembed**',
      contentType: 'application/json',
      body: JSON.stringify({
        title: 'Spectrum 2 in five minutes',
      }),
    },
    {
      url: /^https:\/\/video\.tv\.adobe\.com\/v\/[^/?]+\/\?/,
      contentType: 'text/html',
      body: '<html lang="en"><body></body></html>',
    },
  ],
};

for (const { provider, selector, title } of [
  { provider: 'youtube.com', selector: '.section > .video', title: 'Getting started with Author Kit' },
  { provider: 'video.tv.adobe.com', selector: '.adobe-authored .video', title: 'Spectrum 2 in five minutes' },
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

    const player = page.locator(`${selector} iframe`);
    await player.scrollIntoViewIfNeeded();
    await expect.poll(() => metadataRequests.length).toBe(1);
    await expect(player).toHaveAttribute('title', title);

    await page.evaluate(() => window.scrollTo(0, 0));
    await nextPaint();
    await player.scrollIntoViewIfNeeded();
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

  await expect(page.locator('.embedded .video')).toMatchAriaSnapshot(`
    - figure "A short tour of the authoring tools.":
      - iframe
      - paragraph: A short tour of the authoring tools.
  `);
});

test(`${block.name} block renders a titled provider player without an overlay or focus change`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Provider wiring is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  const player = page.locator('.embedded .video-player iframe');
  await expect(player).toHaveAttribute('title', 'Author Kit in five minutes');
  await expect(player).toHaveAttribute('loading', 'lazy');
  await expect(player).not.toBeFocused();
  await expect(page.locator('.embedded button, .embedded .video-control-face, .embedded [role="status"]')).toHaveCount(0);
  expect(new URL(await player.getAttribute('src')).searchParams.get('autoplay')).toBe('0');
});

test(`${block.name} block plays an Adobe Video Publishing Cloud video`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Provider wiring is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  const adobe = page.locator('.adobe-authored');
  await adobe.scrollIntoViewIfNeeded();
  const player = adobe.locator('.video-player iframe');
  await expect(player).toHaveAttribute('title', 'Spectrum 2 in five minutes');
  const src = new URL(await player.getAttribute('src'));
  expect(src.origin).toBe('https://video.tv.adobe.com');
  expect(src.searchParams.get('learn')).toBe('on');
  expect(src.searchParams.get('autoplay')).toBe('0');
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

for (const selector of ['.embedded .video', '.adobe-authored .video']) {
  test(`${block.name} block allows tabbing into and out of ${selector}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Keyboard navigation is checked at a desktop viewport');
    // Test the host's iframe integration, not the cross-origin provider's controls.
    const routes = block.routes.map((route) => (route.contentType === 'text/html' ? {
      ...route,
      body: '<html lang="en"><body><button type="button">Mock player control</button></body></html>',
    } : route));
    await gotoBlock(page, { ...block, routes });

    const video = page.locator(selector);
    await video.scrollIntoViewIfNeeded();
    await video.frameLocator('iframe').getByRole('button').waitFor();
    await video.evaluate((el) => {
      const before = document.createElement('a');
      before.id = 'before-player';
      before.href = '#not-a-video';
      before.textContent = 'Before the player';
      const after = before.cloneNode(true);
      after.id = 'after-player';
      after.textContent = 'After the player';
      el.before(before);
      el.after(after);
      before.focus();
    });

    await page.keyboard.press('Tab');
    await expect(video.frameLocator('iframe').getByRole('button')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#after-player')).toBeFocused();
  });
}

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
