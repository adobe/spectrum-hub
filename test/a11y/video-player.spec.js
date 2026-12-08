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

test('normal section loading keeps auto-blocked videos hidden until their CSS is ready', async ({ page }) => {
  let releaseStyles;
  const stylesGate = new Promise((resolve) => { releaseStyles = resolve; });
  await page.route('**/blocks/video/video.css', async (route) => {
    await stylesGate;
    await route.continue();
  });
  await page.route('**/video-css-readiness', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html lang="en" class="spectrum-edge">
      <head><title>Video CSS readiness</title>
        <link rel="stylesheet" href="/styles/styles.css">
      </head><body><main id="area"><div><div class="columns medium">
        <div>
          <div><p><a href="/clip.mp4">Example clip</a></p></div>
          <div><h3>Native video</h3><p>Example description.</p></div>
        </div>
        <div>
          <div><p><a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">Provider clip</a></p></div>
          <div><h3>Provider video</h3><p>Example description.</p></div>
        </div>
      </div></div></main><script type="module">
        import { loadArea, setConfig } from '/scripts/ak.js';
        setConfig({
          components: ['fragment', 'profile'],
          hostnames: [],
          locales: { '': { lang: 'en' } },
          linkBlocks: [{ video: '.mp4' }, { video: 'https://www.youtube' }],
        });
        window.areaStarted = true;
        await loadArea({ area: document.getElementById('area') });
        window.areaReady = true;
      </script></body></html>`,
  }));
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<html lang="en"><body></body></html>',
  }));
  await page.route('**/clip.mp4', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/video-css-readiness', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.areaStarted);

  try {
    await expect(page.locator('.video-stage')).toHaveCount(2);
    await expect(page.locator('.section')).toBeHidden();
    await expect(page.locator('.columns .col')).toHaveCount(0);
    expect(await page.evaluate(() => Boolean(window.areaReady))).toBe(false);
  } finally {
    releaseStyles();
  }

  await page.waitForFunction(() => window.areaReady);
  await expect(page.locator('.section')).toBeVisible();
  await expect(page.locator('.columns .col .video-stage')).toHaveCount(2);
  await expect(page.locator('.video-control')).toBeVisible();
  await expect(page.locator('.video-control-face')).toHaveCSS('width', '50px');
  await expect(page.locator('link[href$="/blocks/video/video.css"]')).toHaveCount(1);
});

test('the native player builder leaves stylesheet loading to its host', async ({ page }) => {
  const styles = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'stylesheet') { styles.push(request.url()); }
  });
  await page.route('**/native-without-css', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html lang="en"><head><title>Native player without CSS</title></head>
      <body><script type="module">
        import { setConfig } from '/scripts/ak.js';
        import buildVideoPlayer from '/scripts/utils/video-player.js';
        setConfig();
        document.body.append(buildVideoPlayer({ src: '/clip.mp4', title: 'Example clip' }));
        window.playerReady = true;
      </script></body></html>`,
  }));
  await page.route('**/clip.mp4', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/native-without-css');
  await page.waitForFunction(() => window.playerReady);

  await expect(page.locator('.video-control')).toHaveCount(1);
  await expect(page.locator('link[rel="stylesheet"]')).toHaveCount(0);
  expect(styles).toEqual([]);
});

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

for (const colorScheme of ['light', 'dark']) {
  test(`player preserves its control contrast in ${colorScheme} forced-colors mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await gotoPlayer(page);

    const stage = page.locator('.size-small');
    const face = stage.locator('.video-control-face');
    const palette = await face.evaluate((el) => {
      const style = getComputedStyle(el);
      return { background: style.backgroundColor, foreground: style.color };
    });

    await page.emulateMedia({ colorScheme, forcedColors: 'active', reducedMotion: 'reduce' });

    await expect(face).toHaveCSS('background-color', palette.background);
    await expect(face).toHaveCSS('color', palette.foreground);
    await expect(stage.locator('.video-control')).toHaveCSS('forced-color-adjust', 'auto');

    await page.locator('#before').focus();
    await page.keyboard.press('Tab');

    await expect(stage.locator('.video-control')).toBeFocused();
    await expect(face).toHaveCSS('outline-style', 'solid');
    await expect(face).toHaveCSS('outline-color', palette.foreground);
  });
}

test('player exposes one named control and an empty status region', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'ARIA tree is browser/viewport-agnostic; only the chromium project needs to run it');

  await gotoPlayer(page);

  await expect(page.locator('.size-small')).toMatchAriaSnapshot(`
    - 'button "Play Button opens with a bounce"'
    - status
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

test('playback failure is visible and announced while keyboard retry preserves focus', async ({ page, makeAxeBuilder }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/failed-video.mp4', (route) => route.fulfill({ status: 404, body: '' }));
  await gotoPlayer(page);

  const stage = page.locator('.size-small');
  const video = stage.locator('video');
  const control = stage.locator('.video-control');
  const stream = await video.evaluateHandle((el) => el.srcObject);
  const initialBounds = await stage.boundingBox();
  await video.evaluate((el) => {
    el.preload = 'none';
    el.srcObject = null;
    el.src = '/failed-video.mp4';
  });
  await control.press('Enter');

  const status = stage.getByRole('status');
  await expect(status).toHaveText('Video could not be played. Try again.');
  await expect(status).toBeInViewport({ ratio: 1 });
  await expect(control).toHaveAttribute('aria-label', 'Play Button opens with a bounce');
  await expect(control).toBeFocused();
  const bounds = await stage.boundingBox();
  const messageBounds = await status.boundingBox();
  expect(bounds.height).toBe(initialBounds.height);
  expect(messageBounds.x).toBeGreaterThanOrEqual(bounds.x);
  expect(messageBounds.y).toBeGreaterThanOrEqual(bounds.y);
  expect(messageBounds.x + messageBounds.width).toBeLessThanOrEqual(bounds.x + bounds.width);
  expect(messageBounds.y + messageBounds.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  await expect(stage).toMatchAriaSnapshot(`
    - 'button "Play Button opens with a bounce"'
    - status: Video could not be played. Try again.
  `);
  const results = await makeAxeBuilder().analyze();
  expect(results.violations, formatViolations(results.violations)).toHaveLength(0);
  expect(errors).toEqual([]);

  await video.evaluate((el, liveStream) => {
    el.removeAttribute('src');
    el.srcObject = liveStream;
  }, stream);
  await control.press('Enter');

  await expect(video).toHaveJSProperty('paused', false);
  await expect(control).toHaveAttribute('aria-label', 'Pause Button opens with a bounce');
  await expect(control).toBeFocused();
  await expect(status).toBeEmpty();
  expect(errors).toEqual([]);
  await stream.dispose();
});

test('offscreen MP4 sources wait for intersection or Play without changing dimensions', async ({ page }) => {
  const requests = [];
  await page.route('**/lazy-player-*.mp4', (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${PATH}?source-loading`);
  await page.waitForSelector('body[data-ready="true"]');

  const posterless = page.locator('.size-small');
  const poster = page.locator('.size-medium');
  const initialBounds = await posterless.boundingBox();
  await expect(posterless.locator('video')).not.toHaveAttribute('src');
  await expect(poster.locator('video')).not.toHaveAttribute('src');
  expect(requests).toEqual([]);

  await posterless.scrollIntoViewIfNeeded();
  await expect.poll(() => requests).toEqual(['/lazy-player-size-small.mp4']);
  await expect(posterless.locator('video')).toHaveAttribute('preload', 'metadata');
  const bounds = await posterless.boundingBox();
  expect(bounds.width).toBe(initialBounds.width);
  expect(bounds.height).toBe(initialBounds.height);

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(posterless).not.toBeInViewport();
  await posterless.scrollIntoViewIfNeeded();
  await expect(posterless).toBeInViewport();
  await poster.scrollIntoViewIfNeeded();
  await expect(poster).toBeInViewport();
  await expect(poster.locator('video')).not.toHaveAttribute('src');
  expect(requests).toEqual(['/lazy-player-size-small.mp4']);

  await poster.locator('.video-control').press('Enter');
  await expect.poll(() => requests).toEqual([
    '/lazy-player-size-small.mp4',
    '/lazy-player-size-medium.mp4',
  ]);
});

test('Play starts real MP4s before intersection callbacks and later observation does not reset them', async ({ page }) => {
  const clip = Buffer.from(await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const context = canvas.getContext('2d');
    const stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/mp4' });
    const chunks = [];
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    let frames = 0;
    const paint = () => {
      context.fillRect(0, 0, canvas.width, canvas.height);
      frames += 1;
      if (frames < 30) {
        requestAnimationFrame(paint);
      } else {
        recorder.stop();
      }
    };
    paint();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
  }));
  await page.addInitScript(() => {
    const NativeObserver = window.IntersectionObserver;
    const callbacks = [];
    window.visibleVideoIntersections = 0;
    window.IntersectionObserver = class extends NativeObserver {
      constructor(callback, options) {
        super((entries, observer) => {
          window.visibleVideoIntersections += entries
            .filter((entry) => entry.isIntersecting).length;
          callbacks.push(() => callback(entries, observer));
        }, options);
      }
    };
    window.releaseVideoIntersections = () => callbacks.splice(0).forEach((callback) => callback());
  });
  const requests = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/lazy-player-*.mp4', (route) => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ contentType: 'video/mp4', body: clip });
  });
  await page.goto(`${PATH}?source-loading`);
  await page.waitForSelector('body[data-ready="true"]');

  for (const size of ['small', 'medium']) {
    const stage = page.locator(`.size-${size}`);
    const video = stage.locator('video');
    await expect(video).not.toHaveAttribute('src');
    await video.evaluate((el) => { el.loop = true; });
    await stage.locator('.video-control').press('Enter');
    await expect(video).toHaveJSProperty('paused', false);
    await expect.poll(() => video.evaluate((el) => el.readyState)).toBeGreaterThanOrEqual(2);
  }
  await expect.poll(() => page.evaluate(() => window.visibleVideoIntersections)).toBeGreaterThan(0);
  await page.evaluate(() => window.releaseVideoIntersections());
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));

  for (const size of ['small', 'medium']) {
    await expect(page.locator(`.size-${size} video`)).toHaveJSProperty('paused', false);
    await expect(page.locator(`.size-${size} .video-control`)).toHaveAttribute('data-state', 'playing');
  }
  expect(requests.sort()).toEqual(['/lazy-player-size-medium.mp4', '/lazy-player-size-small.mp4']);
  expect(errors).toEqual([]);
});
