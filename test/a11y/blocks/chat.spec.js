import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../axe-test.js';
import { gotoBlock, formatViolations } from '../block-a11y.js';

const welcome = '<div><h1>Ask about Spectrum.</h1></div><div><ul>'
  + '<li>What is Spectrum?</li><li>How do I use tokens?</li>'
  + '<li>Where do I start?</li></ul></div>';
const block = {
  name: 'chat',
  path: '/test/a11y/fixtures/chat.html',
  readySelector: 'body[data-ready="true"]',
  routes: [
    {
      url: '**/test/a11y/fixtures/chat.html*',
      contentType: 'text/html',
      body: readFileSync(new URL('../fixtures/chat.html', import.meta.url), 'utf8'),
    },
    {
      url: '**/fragments/nav/ai-chat-header',
      contentType: 'text/html',
      body: `<main>
        <div><p><a href="/">Spectrum</a></p></div>
        <div><ul><li><a href="/tools/widgets/action-button#chat" title="audience:private">Ask Spectrum AI</a></li></ul></div>
      </main>`,
    },
    { url: '**/fragments/private/ai-chat.plain.html', contentType: 'text/html', body: welcome },
  ],
};

test.beforeEach(async ({ page }) => {
  await page.route('**/blocks/chat/chat.local.json', (route) => route.fulfill({
    status: 404,
    body: 'Local live configuration is intentionally unavailable in shell tests.',
  }));
});

async function openChat(page) {
  await gotoBlock(page, block);
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.getByRole('dialog', { name: 'AI Assistant' })).toBeVisible();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
  // Scan settled colors, not the entrance animation's opacity.
  await expect(page.locator('.chat dialog')).toHaveCSS('transform', 'none');
}

test('chat block in light/default mode has no WCAG 2.2 AA violations', async ({ page, makeAxeBuilder }) => {
  await openChat(page);
  const results = await makeAxeBuilder().analyze();
  expect(results.violations, formatViolations(results.violations)).toHaveLength(0);
});

test('chat block matches its expected accessibility tree', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Only the chromium project needs the shared ARIA tree');
  await openChat(page);
  await expect(page.getByRole('dialog')).toMatchAriaSnapshot(`
    - dialog "AI Assistant":
      - heading "AI Assistant" [level=2]
      - text: Beta
      - button "New chat" [disabled]
      - button "Close chat"
      - region "Conversation":
        - status: Chat is not connected yet. Sending messages will be available after the Algolia integration is configured.
        - group "System message":
          - heading "Ask about Spectrum." [level=1]
          - group "Example questions":
            - heading "Example questions" [level=2]
            - button "What is Spectrum?"
            - button "How do I use tokens?"
            - button "Where do I start?"
      - textbox "Message Spectrum AI" [disabled]:
        - /placeholder: Ask about Spectrum
      - button "Add attachments" [disabled]
      - button "Send message" [disabled]
      - text: Messages cannot be sent in this preview.
  `);
});

test('chat block in dark mode has no WCAG 2.2 AA violations', async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openChat(page);
  await expect(page.getByRole('dialog')).toHaveCSS('color-scheme', 'dark');
  const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  await testInfo.attach('accessibility-scan-results', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json',
  });
  expect(results.violations, formatViolations(results.violations)).toHaveLength(0);
});

test('header activation is lazy and repeated opens reuse one initialized panel', async ({ page }) => {
  const requests = [];
  const errors = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install();
  await gotoBlock(page, block);
  await page.clock.fastForward(5000);
  expect(requests.filter((url) => /\/blocks\/chat\/|\/ai-toolkit\/|\/fragments\/private\/ai-chat/.test(url))).toEqual([]);
  expect(requests.filter((url) => url.endsWith('/fragments/nav/ai-chat-header'))).toHaveLength(1);
  await page.clock.resume();
  await expect(page.locator('.chat')).toHaveCount(0);
  const launcher = page.getByRole('button', { name: 'Ask Spectrum AI' });
  await launcher.click();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeDisabled();
  await expect(page.locator('.chat-welcome swc-suggestion-item')).toHaveText([
    'What is Spectrum?', 'How do I use tokens?', 'Where do I start?',
  ]);
  await page.getByRole('button', { name: 'Close chat' }).click();
  await expect(launcher).toBeFocused();
  await launcher.click();
  await expect(page.locator('.chat dialog[open]')).toHaveCount(1);
  expect(requests.filter((url) => url.endsWith('/fragments/private/ai-chat.plain.html'))).toHaveLength(1);
  expect(errors).toEqual([]);
  expect(requests.filter((url) => /algolia(net|\.com)|algolia-chat/.test(url))).toEqual([]);
});

test('opening and closing chat preserves page styles and rem-based layout', async ({ page }) => {
  await gotoBlock(page, block);
  await page.evaluate(async () => {
    await document.fonts.ready;
    const sentinel = document.createElement('p');
    sentinel.id = 'page-size-sentinel';
    sentinel.style.inlineSize = '10rem';
    sentinel.textContent = 'Existing page content';
    document.querySelector('main .section').append(sentinel);
  });
  const pageStyles = () => page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      fontSize: root.fontSize,
      fontFamily: root.fontFamily,
      background: root.backgroundColor,
      scheme: root.colorScheme,
      remWidth: document.querySelector('#page-size-sentinel').getBoundingClientRect().width,
    };
  });
  const before = await pageStyles();
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
  expect(await pageStyles()).toEqual(before);
  const toolkitStyles = await page.locator('swc-prompt-field').evaluate((prompt) => {
    const styles = getComputedStyle(prompt);
    return {
      token: styles.getPropertyValue('--swc-font-size').trim(),
      registeredColor: styles.getPropertyValue('--swc-prompt-field-brand-color').trim(),
    };
  });
  expect(toolkitStyles.token).not.toBe('');
  expect(toolkitStyles.registeredColor).not.toBe('');
  await page.getByRole('button', { name: 'Close chat' }).click();
  expect(await pageStyles()).toEqual(before);
});

test('a failed toolkit stylesheet load produces a visible error', async ({ page }) => {
  await gotoBlock(page, block);
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  await page.route('**/deps/components/dist/patterns/ai-toolkit/index.css', async (route) => {
    await pending;
    await route.abort();
  });
  const launcher = page.getByRole('button', { name: 'Ask Spectrum AI' });
  const requested = page.waitForRequest('**/deps/components/dist/patterns/ai-toolkit/index.css');
  try {
    await launcher.click();
    await requested;
    await launcher.click();
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(page.getByRole('alert')).toContainText('Chat could not load');
  await expect(launcher).not.toHaveAttribute('aria-busy');
});

test('the non-modal panel leaves background pointer and keyboard interaction available', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openChat(page);
  const link = page.getByRole('link', { name: 'Background link' });
  await link.click();
  await expect(page).toHaveURL(/#main-content$/);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close chat' }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(link).toBeFocused();
});

test('Escape inside chat closes it and restores the launcher', async ({ page }) => {
  await openChat(page);
  const close = page.getByRole('button', { name: 'Close chat' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask Spectrum AI' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Ask Spectrum AI' })).toHaveAttribute('aria-expanded', 'false');
});

test('Escape on the page does not close chat', async ({ page }) => {
  await openChat(page);
  const link = page.getByRole('link', { name: 'Background link' });
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(link).toBeFocused();
});

test('closing chat does not steal focus from the page', async ({ page }) => {
  await openChat(page);
  const link = page.getByRole('link', { name: 'Background link' });
  await link.focus();
  await page.locator('.chat se-dialog').evaluate((dialog) => new Promise((resolve) => {
    dialog.addEventListener('close', resolve, { once: true });
    dialog.close();
  }));
  await expect(link).toBeFocused();
  await expect(page.getByRole('button', { name: 'Ask Spectrum AI' })).toHaveAttribute('aria-expanded', 'false');
});

test('the right-aligned panel stays below the header without reflowing the page', async ({ page }) => {
  await gotoBlock(page, block);
  const before = await page.locator('main').boundingBox();
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  const dialog = page.locator('.chat dialog');
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
  await expect(dialog).toHaveCSS('transform', 'none');
  const panel = await dialog.boundingBox();
  const header = await page.locator('header').boundingBox();
  const viewport = page.viewportSize();
  expect(panel.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(viewport.width - panel.x - panel.width).toBeLessThanOrEqual(32);
  expect(panel.y + panel.height).toBeLessThanOrEqual(viewport.height - 16);
  expect(await page.locator('main').boundingBox()).toEqual(before);
  if (viewport.width < 800) {
    expect(panel.width).toBeGreaterThanOrEqual(viewport.width - 32);
  } else {
    expect(panel.x).toBeGreaterThan(viewport.width / 2);
  }
  await expect(page.getByText('Beta', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New chat' })).toBeDisabled();
});

test('conversation scrolling keeps the header and composer in place', async ({ page }) => {
  await gotoBlock(page, block);
  await page.route('**/fragments/private/ai-chat.plain.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<div><h1>Ask about Spectrum.</h1></div><div><ul>
      ${Array.from({ length: 25 }, (_, i) => `<li>Question ${i + 1}?</li>`).join('')}
      </ul></div>`,
  }));
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('.chat dialog')).toHaveCSS('transform', 'none');
  const header = page.locator('.chat-header');
  const composer = page.locator('swc-prompt-field');
  const before = { header: await header.boundingBox(), composer: await composer.boundingBox() };
  const region = page.getByRole('region', { name: 'Conversation', exact: true });
  await expect(region).toBeVisible();
  const scrollTop = await region.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  expect(scrollTop).toBeGreaterThan(0);
  expect(await header.boundingBox()).toEqual(before.header);
  expect(await composer.boundingBox()).toEqual(before.composer);
  await expect(page.getByRole('button', { name: 'Close chat' })).toBeInViewport();
  await expect(composer).toBeInViewport();
});

test('suggestion buttons prefill without submitting and retain the selection after reopening', async ({ page }) => {
  await openChat(page);
  const composer = page.getByRole('textbox', { name: 'Message Spectrum AI' });
  await page.getByRole('button', { name: 'What is Spectrum?', exact: true }).click();
  await expect(composer).toHaveValue('What is Spectrum?');
  const second = page.getByRole('button', { name: 'How do I use tokens?', exact: true });
  await second.focus();
  await page.keyboard.press('Enter');
  await expect(composer).toHaveValue('How do I use tokens?');
  await expect(composer).toBeDisabled();
  await expect(page.locator('swc-conversation-turn')).toHaveCount(1);
  await page.getByRole('button', { name: 'Close chat' }).click();
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(composer).toHaveValue('How do I use tokens?');
});

test('the panel slides and fades closed while its controls become inert', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openChat(page);
  const dialog = page.locator('.chat dialog');
  await expect(dialog).toHaveCSS('transform', 'none');
  const exit = await dialog.evaluate(async (el) => {
    el.getRootNode().host.close();
    await new Promise(requestAnimationFrame);
    return {
      visibility: getComputedStyle(el).visibility,
      properties: el.getAnimations().map((animation) => animation.transitionProperty),
      inert: el.getRootNode().host.inert,
    };
  });
  expect(exit.visibility).toBe('visible');
  expect(exit.properties).toEqual(expect.arrayContaining(['opacity', 'transform']));
  expect(exit.inert).toBe(true);
  await expect(dialog).not.toBeVisible();
});

test('reduced motion removes panel transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openChat(page);
  const dialog = page.locator('.chat dialog');
  await expect(dialog).toHaveCSS('transition-duration', '0s');
  await expect(dialog).toHaveCSS('transform', 'none');
  await page.getByRole('button', { name: 'Close chat' }).click();
  await expect(dialog).not.toBeVisible();
});

test('the panel can reopen while welcome content is still loading', async ({ page }) => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  await gotoBlock(page, block);
  await page.route('**/fragments/private/ai-chat.plain.html', async (route) => {
    await pending;
    await route.fulfill({ contentType: 'text/html', body: welcome });
  });
  const launcher = page.getByRole('button', { name: 'Ask Spectrum AI' });
  try {
    await launcher.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Close chat' }).click();
    await expect(launcher).toBeFocused();
    await launcher.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  } finally {
    release();
  }
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
  await expect(page.getByRole('button', { name: 'Close chat' })).toBeFocused();
});

test('welcome failure stays non-blocking and can be retried', async ({ page }) => {
  const errors = [];
  page.on('console', (message) => {
    if (message.text().includes('503')) { errors.push(message.text()); }
  });
  await gotoBlock(page, block);
  await page.route('**/fragments/private/ai-chat.plain.html', (route) => route.fulfill({ status: 503, body: '' }));
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.locator('.chat-content-notice')).toContainText('could not load');
  await expect(page.locator('.chat-welcome')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close chat' })).toBeEnabled();
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeDisabled();
  expect(errors.length).toBeGreaterThan(0);
  await page.route('**/fragments/private/ai-chat.plain.html', (route) => route.fulfill({ contentType: 'text/html', body: welcome }));
  await page.getByRole('button', { name: 'Retry welcome content' }).click();
  await expect(page.locator('.chat-welcome swc-suggestion-item')).toHaveCount(3);
  await expect(page.locator('.chat-content-notice')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close chat' })).toBeFocused();
});

test('a pending welcome retry retains focus without stealing it back from the page', async ({ page }) => {
  await gotoBlock(page, block);
  await page.route('**/fragments/private/ai-chat.plain.html', (route) => route.fulfill({ status: 503, body: '' }));
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  const retry = page.getByRole('button', { name: 'Retry welcome content' });
  await expect(retry).toBeVisible();
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  let requests = 0;
  await page.route('**/fragments/private/ai-chat.plain.html', async (route) => {
    requests += 1;
    await pending;
    await route.fulfill({ contentType: 'text/html', body: welcome });
  });
  const link = page.getByRole('link', { name: 'Background link' });
  try {
    await retry.click();
    await expect(retry).toBeFocused();
    await page.keyboard.press('Enter');
    await link.focus();
  } finally {
    release();
  }
  await expect(page.locator('.chat-welcome')).toBeVisible();
  await expect(link).toBeFocused();
  expect(requests).toBe(1);
});

test('long authored content fits a narrow viewport without hiding the close control', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await gotoBlock(page, block);
  await page.route('**/fragments/private/ai-chat.plain.html', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<div><h1>Hello.</h1></div><div><ul><li>${'Question'.repeat(80)}</li></ul></div>`,
  }));
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
  const dimensions = await page.locator('.chat dialog').evaluate((dialog) => ({
    width: dialog.clientWidth,
    contentWidth: dialog.scrollWidth,
    height: dialog.clientHeight,
    contentHeight: dialog.scrollHeight,
  }));
  expect(dimensions.contentWidth).toBeLessThanOrEqual(dimensions.width);
  expect(dimensions.contentHeight).toBeLessThanOrEqual(dimensions.height);
  const content = await page.locator('.chat-body').evaluate((region) => ({
    width: region.clientWidth,
    contentWidth: region.scrollWidth,
  }));
  expect(content.contentWidth).toBeLessThanOrEqual(content.width);
  await expect(page.getByRole('button', { name: 'Close chat' })).toBeInViewport();
  await expect(page.locator('swc-prompt-field')).toBeInViewport();
});

test('a failed chat module import shows a launcher error and clears its busy state', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await gotoBlock(page, block);
  await page.route('**/blocks/chat/chat.js', (route) => route.abort());
  const launcher = page.getByRole('button', { name: 'Ask Spectrum AI' });
  await launcher.click();
  await expect(page.getByRole('alert')).toContainText('Chat could not load');
  await expect(launcher).not.toHaveAttribute('aria-busy');
  await expect(page.locator('.chat')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a failed vendor load shows a recoverable error instead of an unhandled rejection', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await gotoBlock(page, block);
  await page.route('**/deps/components/dist/patterns/ai-toolkit/index.js', (route) => route.abort());
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.getByRole('alert')).toContainText('could not load');
  await expect(page.getByRole('button', { name: 'Close chat' })).toBeEnabled();
  await page.unroute('**/deps/components/dist/patterns/ai-toolkit/index.js');
  await page.getByRole('button', { name: 'Reload page' }).click();
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
  expect(errors).toEqual([]);
});

test('anonymous CDN visitors do not receive a launcher or load chat resources', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  await gotoBlock(page, { ...block, path: `${block.path}?cdn=1` });
  await expect(page.getByRole('link', { name: 'Spectrum', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask Spectrum AI' })).toHaveCount(0);
  await expect(page.locator('.chat')).toHaveCount(0);
  expect(requests.filter((url) => /\/blocks\/chat\/|\/ai-toolkit\/|\/fragments\/private\/ai-chat/.test(url))).toEqual([]);
});

for (const status of [401, 403]) {
  test(`a ${status} private fragment response never renders its body or fetches a public fallback`, async ({ page }) => {
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    await gotoBlock(page, block);
    await page.route('**/fragments/private/ai-chat.plain.html', (route) => route.fulfill({
      status,
      contentType: 'text/html',
      body: '<div><h1>Protected welcome</h1></div><div><ul><li>Protected question</li></ul></div>',
    }));
    await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
    await expect(page.locator('.chat-content-notice')).toContainText('could not load');
    await expect(page.getByText('Protected welcome')).toHaveCount(0);
    await expect(page.locator('.chat-welcome')).toHaveCount(0);
    expect(requests.filter((url) => url.includes('/fragments/public/'))).toEqual([]);
  });
}
