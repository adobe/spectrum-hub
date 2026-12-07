import { test, expect } from '@playwright/test';

/*
 * The size and ratio modifiers are not independent: a size sets the width,
 * and the ratio derives the height from it. This locks the full table the
 * design gives, so neither modifier can drift from the other.
 */
const WIDTHS = { large: 1500, medium: 799, small: 316 };

const HEIGHTS = {
  '16-9': { large: 844, medium: 449, small: 178 },
  '1-1': { large: 1500, medium: 799, small: 316 },
  '4-3': { large: 1125, medium: 599, small: 237 },
  '9-16': { large: 2667, medium: 1420, small: 562 },
};

test('every size and ratio pair matches the design table', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Layout is engine-agnostic; only the chromium project needs to run it');

  // Wide enough that no size is clamped, so each block shows its full size.
  await page.setViewportSize({ width: 1800, height: 900 });
  await page.goto('/test/a11y/fixtures/video-sizes.html');
  await page.waitForSelector('body[data-ready="true"]');

  const measured = await page.evaluate(() => Object.fromEntries(
    [...document.querySelectorAll('.video')].map((block) => {
      const box = block.querySelector('.video-stage').getBoundingClientRect();
      return [block.id, { width: Math.round(box.width), height: Math.round(box.height) }];
    }),
  ));

  const expected = {};
  for (const [ratio, heights] of Object.entries(HEIGHTS)) {
    for (const [size, height] of Object.entries(heights)) {
      expected[`${size}-${ratio}`] = { width: WIDTHS[size], height };
    }
  }

  // The unsized block takes the default size, so it measures as large.
  expected['no-size'] = { width: WIDTHS.large, height: HEIGHTS['16-9'].large };

  expect(measured).toEqual(expected);
});

test('the control inset follows the video width, not the size class', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Layout is engine-agnostic; only the chromium project needs to run it');

  await page.setViewportSize({ width: 1800, height: 900 });
  await page.goto('/test/a11y/fixtures/video-sizes.html');
  await page.waitForSelector('body[data-ready="true"]');

  const measured = await page.evaluate(async () => {
    const settle = () => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });

    const insetAt = async (id, width) => {
      const block = document.getElementById(id);
      if (width) { block.style.maxInlineSize = `${width}px`; }
      await settle();
      const stage = block.querySelector('.video-stage');
      const stageBox = stage.getBoundingClientRect();
      const controlBox = stage.querySelector('.video-control').getBoundingClientRect();
      return Math.round(stageBox.x + stageBox.width - controlBox.x - controlBox.width);
    };

    const results = {};
    for (const width of [320, 449, 450, 899, 900, 1400]) {
      // eslint-disable-next-line no-await-in-loop
      results[width] = await insetAt('large-16-9', width);
    }
    // Capped at 316px, so it never leaves the narrowest band.
    results.small = await insetAt('small-16-9');
    return results;
  });

  expect(measured).toEqual({
    320: 16, 449: 16, 450: 24, 899: 24, 900: 32, 1400: 32, small: 16,
  });
});

test('the control is operable with a mouse, and the video starts paused', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Behaviour is engine-agnostic; only the chromium project needs to run it');

  await page.goto('/test/a11y/fixtures/video-sizes.html');
  await page.waitForSelector('body[data-ready="true"]');

  const control = page.locator('#large-16-9 .video-control');
  const video = page.locator('#large-16-9 video');

  // Nothing plays until a reader asks for it.
  await expect(video).toHaveJSProperty('paused', true);
  await expect(control).toHaveAttribute('data-state', 'paused');

  // A real pointer press, not a dispatched event: the facade's decorative
  // control is click-through, and that must not reach this one.
  await control.click();

  await expect(control).toHaveAttribute('data-state', 'playing');
  await expect(video).toHaveJSProperty('paused', false);

  await control.click();

  await expect(control).toHaveAttribute('data-state', 'paused');
  await expect(video).toHaveJSProperty('paused', true);
});
