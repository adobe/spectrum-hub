import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './axe-test.js';
import { formatViolations } from './block-a11y.js';

/*
 * The shared player is not a block, so it has no entry in coverage.spec.js.
 * It is covered here because every block that renders video inherits this
 * control, and because the Product Equity review signed off on exactly these
 * keyboard interactions.
 */
const PATH = '/test/a11y/fixtures/video-player.html';

async function gotoPlayer(page) {
  await page.goto(PATH);
  await page.waitForSelector('.video-control');
}

test('a standalone player stays styled without the legacy global player stylesheet', async ({ page }) => {
  await page.route('**/styles/video-player.css', (route) => route.fulfill({
    contentType: 'text/css',
    body: '',
  }));
  await gotoPlayer(page);

  const stage = page.locator('.size-small');
  await expect(stage).toHaveCSS('border-radius', '32px');
  await expect(stage.locator('.video-control-face')).toHaveCSS('width', '50px');
  await expect(stage.locator('.video-control-icon')).toHaveCSS('width', '20px');
});

test('player has no WCAG 2.2 AA violations in light mode', async ({ page, makeAxeBuilder }) => {
  await gotoPlayer(page);

  const results = await makeAxeBuilder().analyze();

  expect(results.violations, formatViolations(results.violations)).toHaveLength(0);
});

test('player has no WCAG 2.2 AA violations in dark mode', async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await gotoPlayer(page);

  const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();

  await testInfo.attach('accessibility-scan-results', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  });

  expect(results.violations, formatViolations(results.violations)).toHaveLength(0);
});

test('player exposes one named control and nothing else', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'ARIA tree is browser/viewport-agnostic; only the chromium project needs to run it');

  await gotoPlayer(page);

  await expect(page.locator('.size-small')).toMatchAriaSnapshot(`
    - 'button "Play Button opens with a bounce"'
  `);
});

test('tab moves focus onto the control and then off it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Keyboard behaviour is engine-agnostic; only the chromium project needs to run it');

  await gotoPlayer(page);

  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.size-small .video-control')).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.locator('.size-medium .video-control')).toBeFocused();
});

test('keyboard focus reveals the focus ring on a tall native player', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Keyboard scrolling is checked at a desktop viewport');
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoPlayer(page);

  const stage = page.locator('.size-large');
  await stage.evaluate((el) => { el.style.aspectRatio = '9 / 16'; });
  expect((await stage.boundingBox()).height).toBeGreaterThan(720);

  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');

  await expect(stage.locator('.video-control')).toBeFocused();
  const face = stage.locator('.video-control-face');
  await expect(face).toBeInViewport({ ratio: 1 });
  await expect(face).toHaveCSS('outline-style', 'solid');
});

test('clicking a tall native player does not scroll to its control', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Pointer scrolling is checked at a desktop viewport');
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoPlayer(page);

  const stage = page.locator('.size-large');
  await stage.evaluate((el) => {
    el.style.aspectRatio = '9 / 16';
    el.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  const { x, y } = await stage.boundingBox();
  const scrollBefore = await page.evaluate(() => window.scrollY);

  await page.mouse.click(x + 40, y + 80);

  await expect(stage.locator('.video-control')).toHaveAttribute('data-state', 'playing');
  await page.evaluate(() => new Promise(requestAnimationFrame));
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
});

test('enter plays the video and keeps focus on the control', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Keyboard behaviour is engine-agnostic; only the chromium project needs to run it');

  await gotoPlayer(page);
  const control = page.locator('.size-small .video-control');
  await control.focus();

  await page.keyboard.press('Enter');

  await expect(control).toHaveAttribute('aria-label', 'Pause Button opens with a bounce');
  await expect(control).toBeFocused();
  await expect(page.locator('.size-small video')).toHaveJSProperty('paused', false);
});

test('space pauses a playing video and keeps focus on the control', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Keyboard behaviour is engine-agnostic; only the chromium project needs to run it');

  await gotoPlayer(page);
  const control = page.locator('.size-small .video-control');
  await control.focus();
  await page.keyboard.press('Enter');
  await expect(control).toHaveAttribute('aria-label', 'Pause Button opens with a bounce');

  await page.keyboard.press('Space');

  await expect(control).toHaveAttribute('aria-label', 'Play Button opens with a bounce');
  await expect(control).toBeFocused();
  await expect(page.locator('.size-small video')).toHaveJSProperty('paused', true);
});

test('each player is controlled independently', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Behaviour is engine-agnostic; only the chromium project needs to run it');

  await gotoPlayer(page);

  await page.locator('.size-small .video-control').press('Enter');

  await expect(page.locator('.size-small video')).toHaveJSProperty('paused', false);
  await expect(page.locator('.size-medium video')).toHaveJSProperty('paused', true);
  await expect(page.locator('.size-medium .video-control'))
    .toHaveAttribute('aria-label', 'Play Panel slides in from the trailing edge');
});
