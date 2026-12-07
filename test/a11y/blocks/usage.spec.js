import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../axe-test.js';
import { gotoBlock, formatViolations } from '../block-a11y.js';

const block = {
  name: 'usage',
  path: '/test/a11y/fixtures/usage.html',
  readySelector: '.usage-panel',
  // The fixture holds a second block whose panels are videos.
  ariaRoot: '.usage:not(.motion)',
};

test(`${block.name} block does not download the player for linked images`, async ({ page }) => {
  const playerRequests = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/scripts/utils/video-player.js')) {
      playerRequests.push(request.url());
    }
  });
  await gotoBlock(page, { ...block, path: `${block.path}?images-only` });

  await expect(page.locator('.usage-panel a picture')).toBeVisible();
  expect(playerRequests).toHaveLength(0);
});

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

  await expect(page.locator(block.ariaRoot ?? `.${block.name}`)).toMatchAriaSnapshot(`
    - heading "Do" [level=2]
    - paragraph: Use a single primary action per view.
    - figure "Keep the primary action visually distinct.":
      - img "Example of correct usage"
      - text: Recommended Keep the primary action visually distinct.
  `);
});

test(`${block.name} block renders a video in each comparison panel`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Player wiring is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  const motion = page.locator('.usage.motion');
  await expect(motion.locator('.usage-panel .video-stage')).toHaveCount(2);
  expect(await motion.locator('.video-control').evaluateAll(
    (nodes) => nodes.map((n) => n.getAttribute('aria-label')),
  )).toEqual(['Play Panel settles softly', 'Play Panel snaps shut']);
  // The indicators still tell a reader which panel is which.
  await expect(motion.locator('.usage-panel-do')).toHaveCount(1);
  await expect(motion.locator('.usage-panel-dont')).toHaveCount(1);
});

test(`${block.name} block preserves provider embeds and sizing without custom overlays`, async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<html lang="en"><body></body></html>',
  }));
  await page.route('https://video.tv.adobe.com/v/**', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<html lang="en"><body></body></html>',
  }));
  await gotoBlock(page, { ...block, path: `${block.path}?providers` });

  const panels = page.locator('.usage.motion .usage-panel');
  await expect(panels.locator('iframe')).toHaveCount(2);
  await expect(panels.locator('.video-poster, .video-control-face')).toHaveCount(0);
  for (const panel of await panels.all()) {
    const video = panel.locator('.video');
    await expect(video).toHaveCSS('margin-block-start', '0px');
    await expect(video).toHaveCSS('margin-block-end', '0px');
    const stage = await video.locator('.video-stage').boundingBox();
    const player = video.locator('iframe');
    const playerBox = await player.boundingBox();
    expect(stage.width).toBeGreaterThan(0);
    expect(stage.height).toBeCloseTo(stage.width * (9 / 16), 1);
    expect(playerBox.width).toBeCloseTo(stage.width, 1);
    expect(playerBox.height).toBeCloseTo(stage.height, 1);
    await expect(player).toHaveAttribute('loading', 'lazy');
    await expect(player).toHaveAttribute('title', /Panel (settles softly|snaps shut)/);
    expect(new URL(await player.getAttribute('src')).searchParams.get('autoplay')).toBe('0');
    await expect(panel.locator('.usage-caption')).toBeVisible();
    await expect(panel.locator('.usage-indicator')).toBeVisible();
  }
});

test(`${block.name} block leaves the player's own control at its own size`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Styling is engine-agnostic; only the chromium project needs to run it');

  await gotoBlock(page, block);

  // A panel stretches its own media to fill the frame. The player's glyph is
  // an image too, and must not be caught by that.
  for (const icon of await page.locator('.usage.motion .video-control-icon').all()) {
    const box = await icon.boundingBox();
    expect(box.width).toBe(20);
    expect(box.height).toBe(20);
  }

  // The visible circle keeps the size and inset the spec gives it. The
  // button around it covers the whole player, so it measures the player.
  const control = page.locator('.usage.motion .video-control-face').first();
  const stage = page.locator('.usage.motion .video-stage').first();
  const [controlBox, stageBox] = [await control.boundingBox(), await stage.boundingBox()];
  expect(controlBox.width).toBe(50);
  expect(Math.round(stageBox.x + stageBox.width - (controlBox.x + controlBox.width))).toBe(16);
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
