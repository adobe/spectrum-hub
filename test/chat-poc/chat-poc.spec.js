import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { chatAiMark, chatWelcome as welcome } from '../a11y/mocks.js';

const runtime = readFileSync(new URL('../../deps/algolia-chat/algolia-chat.js', import.meta.url));
const runtimeHash = createHash('sha256').update(runtime).digest('hex');
const root = new URL('../../', import.meta.url);
const localOrigin = 'http://localhost:3000';
const runtimePathname = '/deps/algolia-chat/algolia-chat.js';
const localConfig = {
  appId: 'local-poc',
  apiKey: 'fake-local-search-key',
  indexName: 'local-public-docs',
  agentId: 'local-agent',
};
const fixture = readFileSync(new URL('../a11y/fixtures/chat.html', import.meta.url));
const contentTypes = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.json': 'application/json',
};
let unexpected;
let runtimeRequests;
let pageErrors;
let origin;
let configRequests;
let configBody;
let configStatus;
let runtimeStatus;
let welcomeStatus;

test.beforeEach(async ({ page }, testInfo) => {
  unexpected = [];
  runtimeRequests = [];
  pageErrors = [];
  origin = localOrigin;
  configRequests = [];
  configBody = JSON.stringify(localConfig);
  configStatus = 200;
  runtimeStatus = 200;
  welcomeStatus = 200;
  page.on('pageerror', (error) => pageErrors.push(error.message));
  testInfo.annotations.push({ type: 'runtime-sha256', description: runtimeHash });
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    const requests = [];
    window.pocTransport = {
      requests,
      nextStatus: 200,
      emit(index, frames) {
        const request = requests[index];
        if (!request || request.closed) { throw new Error('No open mock response for this request.'); }
        for (const frame of frames) {
          request.controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`));
        }
      },
      finish(index) {
        this.emit(index, [{ type: 'finish' }]);
        const request = requests[index];
        request.closed = true;
        request.controller.close();
        request.removeAbortListener();
      },
    };
    window.fetch = (input, options = {}) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.href !== 'https://local-poc.algolia.net/agent-studio/1/agents/local-agent/completions?compatibilityMode=ai-sdk-5') {
        return fetch(input, options);
      }
      const request = {
        messages: JSON.parse(options.body).messages,
        aborted: false,
        closed: false,
      };
      requests.push(request);
      const status = window.pocTransport.nextStatus;
      window.pocTransport.nextStatus = 200;
      if (status !== 200) {
        request.closed = true;
        return Promise.resolve(new Response('Local test service failure', { status }));
      }
      const stream = new ReadableStream({
        start(controller) { request.controller = controller; },
      });
      const abort = () => {
        request.aborted = true;
        if (!request.closed) {
          request.closed = true;
          request.controller.error(new DOMException('Local test request stopped', 'AbortError'));
        }
      };
      options.signal.addEventListener('abort', abort, { once: true });
      request.removeAbortListener = () => options.signal.removeEventListener('abort', abort);
      if (options.signal.aborted) { abort(); }
      return Promise.resolve(new Response(stream, {
        headers: { 'content-type': 'text/event-stream' },
      }));
    };
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'use.typekit.net' && route.request().resourceType() === 'font') {
      await route.abort('blockedbyclient');
      return;
    }
    if (/^local-poc(?:-dsn|-[123])?\.(?:algolia\.net|algolianet\.com)$/.test(url.hostname)
      && url.pathname === '/1/indexes/*/queries') {
      const { requests } = route.request().postDataJSON();
      await route.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({
          results: requests.map(() => ({
            hits: [], nbHits: 0, page: 0, nbPages: 0, hitsPerPage: 0, processingTimeMS: 0,
          })),
        }),
      });
      return;
    }
    if (url.origin === origin && url.pathname === runtimePathname) {
      runtimeRequests.push(url.href);
      await route.fulfill({
        status: runtimeStatus,
        contentType: 'text/javascript',
        body: runtimeStatus === 200 ? runtime : 'Runtime not available',
      });
      return;
    }
    if (url.origin !== origin) {
      unexpected.push(url.href);
      await route.abort('blockedbyclient');
      return;
    }
    if (url.pathname === '/test/chat-poc/fixture.html') {
      await route.fulfill({ contentType: 'text/html', body: fixture });
    } else if (url.pathname === '/test/chat-poc/dist/index.css') {
      // axe resolves the compatibility stylesheet's nested import against the page URL.
      await route.fulfill({
        path: fileURLToPath(new URL('deps/swc/components/dist/index.css', root)),
        contentType: 'text/css',
      });
    } else if (url.pathname === '/blocks/chat/chat.local.json') {
      configRequests.push(url.pathname);
      await route.fulfill({
        status: configStatus, contentType: 'application/json', body: configBody,
      });
    } else if (url.pathname === '/fragments/nav/ai-chat-header') {
      await route.fulfill({
        contentType: 'text/html',
        body: '<main><div><p><a href="/">Spectrum</a></p></div>'
          + '<div><ul><li><a href="/tools/widgets/action-button#chat" title="audience:private">'
          + 'Ask Spectrum AI</a></li></ul></div></main>',
      });
    } else if (url.pathname === '/img/icons/s2-icon-aimark-20-n.svg') {
      await route.fulfill({ contentType: 'image/svg+xml', body: chatAiMark });
    } else if (url.pathname === '/fragments/private/ai-chat.plain.html') {
      await route.fulfill({
        status: welcomeStatus,
        contentType: 'text/html',
        body: welcomeStatus === 200 ? welcome : 'Private welcome response must not be rendered',
      });
    } else {
      const file = new URL(`.${url.pathname}`, root);
      const extension = url.pathname.slice(url.pathname.lastIndexOf('.'));
      if (!file.href.startsWith(root.href) || !contentTypes[extension]
        || !existsSync(file)) {
        unexpected.push(url.href);
        await route.fulfill({ status: 404, body: 'Unexpected local fixture resource' });
        return;
      }
      await route.fulfill({ path: fileURLToPath(file), contentType: contentTypes[extension] });
    }
  });
  await page.goto('/test/chat-poc/fixture.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
});

test.afterEach(() => {
  expect(unexpected, 'All browser resources must be local or explicitly mocked').toEqual([]);
  expect(pageErrors, 'The real shell, shared components and engine must run without page errors').toEqual([]);
});

async function openPoc(page) {
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'ready');
}

async function ask(page, text, count) {
  await page.getByRole('textbox', { name: 'Message Spectrum AI' }).fill(text);
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.pocTransport.requests.length)).toBe(count);
}

async function answer(page, index, text, { finish = true, sources = [] } = {}) {
  await page.evaluate((data) => {
    const frames = [];
    if (data.sources.length) {
      frames.push(
        { type: 'tool-input-available', toolCallId: 'search-1', toolName: 'search_catalogue', input: {} },
        { type: 'tool-output-available', toolCallId: 'search-1', output: { hits: data.sources } },
      );
    }
    frames.push({ type: 'text-delta', delta: data.text });
    window.pocTransport.emit(data.index, frames);
    if (data.finish) { window.pocTransport.finish(data.index); }
  }, {
    index, text, finish, sources,
  });
}

test('embeds one real inline engine after activation without a nested dialog', async ({ page }) => {
  expect(runtimeRequests).toEqual([]);
  expect(configRequests).toEqual([]);
  expect(await page.evaluate(() => Boolean(customElements.get('algolia-chat')))).toBe(false);
  await openPoc(page);
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Add attachments?/ })).toHaveCount(0);
  await expect(page.locator('algolia-chat')).toHaveCount(1);
  await expect(page.locator('algolia-chat')).toHaveAttribute('default-open-mode', 'inline');
  await expect(page.locator('algolia-chat')).toHaveAttribute('app-id', localConfig.appId);
  await expect(page.locator('algolia-chat')).toHaveAttribute('api-key', localConfig.apiKey);
  await expect(page.locator('algolia-chat')).toHaveAttribute('index-name', localConfig.indexName);
  await expect(page.locator('algolia-agent[role="primary"]'))
    .toHaveAttribute('agent-id', localConfig.agentId);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ask Spectrum.' })).toBeVisible();
  expect(runtimeRequests).toHaveLength(1);
  expect(runtimeRequests[0]).toBe(`${origin}${runtimePathname}`);
});

test('file drops cannot add prompt attachments while the feature is deferred', async ({ page }) => {
  await openPoc(page);
  const result = await page.locator('swc-prompt-field').evaluate(async (prompt) => {
    let uploads = 0;
    prompt.addEventListener('swc-prompt-field-drop', () => { uploads += 1; });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['Deferred attachment'], 'notes.txt', { type: 'text/plain' }));
    const textarea = prompt.shadowRoot.querySelector('textarea');
    const events = ['dragover', 'drop'].map((type) => new DragEvent(type, {
      bubbles: true, composed: true, cancelable: true, dataTransfer,
    }));
    for (const event of events) {
      textarea.dispatchEvent(event);
      await prompt.updateComplete;
    }
    return {
      uploads,
      cancelled: events.every((event) => event.defaultPrevented),
      effect: dataTransfer.dropEffect,
    };
  });
  expect(result).toEqual({ uploads: 0, cancelled: true, effect: 'none' });
  await ask(page, 'Explain tokens.', 1);
  await answer(page, 0, 'Tokens name design decisions.');
  await expect(page.locator('.chat-answer')).toHaveText('Tokens name design decisions.');
  await expect(page.getByRole('button', { name: /Add attachments?/ })).toHaveCount(0);
});

test('keeps the disconnected shell when local configuration is absent', async ({ page }) => {
  configStatus = 404;
  await openPoc(page);
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeDisabled();
  await expect(page.locator('.chat-status')).toContainText('Chat is not connected yet.');
  expect(configRequests).toHaveLength(1);
  expect(runtimeRequests).toEqual([]);
});

test('ignores obsolete runtime URLs and always loads the checked-in engine', async ({ page }) => {
  configBody = JSON.stringify({ ...localConfig, runtimeUrl: 'http://localhost:5199/obsolete.js' });
  await openPoc(page);
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeEnabled();
  expect(runtimeRequests).toEqual([`${origin}${runtimePathname}`]);
});

test('preserves welcome retry controls across connection and New chat', async ({ page }) => {
  welcomeStatus = 401;
  await openPoc(page);
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeEnabled();
  await expect(page.getByRole('dialog')).not.toContainText('Private welcome response');
  welcomeStatus = 200;
  await page.getByRole('button', { name: 'Retry welcome content' }).click();
  await expect(page.getByRole('heading', { name: 'Ask Spectrum.' })).toBeVisible();
  await ask(page, 'Check the recovered welcome.', 1);
  await answer(page, 0, 'Welcome recovered.');
  await expect(page.locator('.chat-answer')).toHaveText('Welcome recovered.');
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ask Spectrum.' })).toBeVisible();
  await page.getByRole('button', { name: 'How do tags and badges differ?', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toHaveValue('How do tags and badges differ?');
  expect(await page.evaluate(() => window.pocTransport.requests.length)).toBe(1);
});

[
  ['invalid JSON', '{'],
  ['a missing key', JSON.stringify({ ...localConfig, apiKey: '' })],
].forEach(([label, body]) => {
  test(`shows a configuration error for ${label} without loading the engine`, async ({ page }) => {
    configBody = body;
    await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
    await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'error');
    await expect(page.getByRole('alert')).toContainText('Chat could not load.');
    await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeDisabled();
    expect(configRequests).toHaveLength(1);
    expect(runtimeRequests).toEqual([]);
  });
});

test('does not silently treat a configuration service failure as missing configuration', async ({ page }) => {
  configStatus = 503;
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'error');
  await expect(page.getByRole('alert')).toContainText('Chat could not load.');
  expect(runtimeRequests).toEqual([]);
});

test('shows a runtime load failure without enabling Send', async ({ page }) => {
  runtimeStatus = 404;
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.locator('.chat se-dialog')).toHaveAttribute('data-state', 'error');
  await expect(page.getByRole('alert')).toContainText('Chat could not load.');
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeDisabled();
  expect(runtimeRequests).toHaveLength(1);
});

[
  'https://chat-poc.test',
  'https://main--spectrum-hub--adobe.aem.page',
  'https://algolia-chat--spectrum-hub--adobe.aem.page',
  'https://another-branch--spectrum-hub--adobe.aem.page',
  'https://algolia-chat--spectrum-hub--adobe.aem.live',
  'https://spectrum.adobe.com',
].forEach((remoteOrigin) => {
  test(`never requests connection configuration or the engine on ${remoteOrigin}`, async ({ page }) => {
    origin = remoteOrigin;
    const modules = [];
    page.on('request', (request) => {
      if (/\/blocks\/chat\/(?:local|engine)\.js$/.test(request.url())) { modules.push(request.url()); }
    });
    await page.goto(`${origin}/test/chat-poc/fixture.html`);
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
    await openPoc(page);
    await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeDisabled();
    expect(configRequests).toEqual([]);
    expect(runtimeRequests).toEqual([]);
    expect(modules).toEqual([]);
  });
});

test('prefills suggestions and streams answers with citations and engine-owned context', async ({ page }) => {
  await openPoc(page);
  await page.getByRole('button', { name: 'How do tags and badges differ?', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toHaveValue('How do tags and badges differ?');
  expect(await page.evaluate(() => window.pocTransport.requests.length)).toBe(0);
  await ask(page, 'How do tags and badges differ?', 1);
  await answer(page, 0, 'Spectrum uses **design tokens**.', {
    finish: false,
    sources: [{
      objectID: 'color', title: 'Color', url: 'https://spectrum.adobe.com/page/color/',
    }],
  });
  await expect(page.locator('.chat-answer')).toHaveText('Spectrum uses design tokens.');
  await expect(page.getByRole('button', { name: 'Stop generating', exact: true })).toBeVisible();
  await page.evaluate(() => window.pocTransport.finish(0));
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sources for this answer', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Color', exact: true }))
    .toHaveAttribute('href', 'https://spectrum.adobe.com/page/color/');
  await ask(page, 'How do those work?', 2);
  const messages = await page.evaluate(() => window.pocTransport.requests[1].messages);
  expect(messages.map(({ role }) => role)).toEqual(['user', 'assistant', 'user']);
  expect(messages[1].parts).toEqual([{ type: 'text', text: 'Spectrum uses **design tokens**.' }]);
  await answer(page, 1, 'They name reusable design decisions.');
  await expect(page.locator('.chat-answer').last()).toHaveText('They name reusable design decisions.');
});

for (const colorScheme of ['light', 'dark']) {
  test(`the engine surface uses gray-25 in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openPoc(page);
    await page.locator('.chat').evaluate((chat) => {
      chat.style.setProperty('--s2-gray-25', 'rgb(24 32 40)');
    });
    const colors = await page.locator('algolia-chat').evaluate((engine) => {
      const sample = document.createElement('span');
      engine.append(sample);
      sample.style.backgroundColor = 'var(--s2-gray-25)';
      const expected = getComputedStyle(sample).backgroundColor;
      sample.style.backgroundColor = 'var(--algolia-surface)';
      const surface = getComputedStyle(sample).backgroundColor;
      sample.remove();
      const slot = engine.shadowRoot.querySelector('slot[name="composer"]');
      if (!slot) { throw new Error('The engine must expose its composer slot.'); }
      for (let el = slot.parentElement; el; el = el.parentElement) {
        const composer = getComputedStyle(el).backgroundColor;
        if (composer !== 'rgba(0, 0, 0, 0)') { return { expected, surface, composer }; }
      }
      throw new Error('The composer must have a painted surface.');
    });
    expect(colors.surface).toBe(colors.expected);
    expect(colors.composer).toBe(colors.expected);
  });
}

test('all chat interface text uses the site Adobe Clean Spectrum VF stack', async ({ page }) => {
  await openPoc(page);
  const mismatches = await page.evaluate(() => {
    const sample = document.createElement('span');
    sample.style.fontFamily = 'var(--s2-font-family)';
    document.body.append(sample);
    const expected = getComputedStyle(sample).fontFamily;
    sample.remove();
    const different = [];
    const visit = (el) => {
      if (el.matches('style, script, template')) { return; }
      const hasText = [...el.childNodes].some((node) => (
        node.nodeType === Node.TEXT_NODE && node.textContent.trim()
      ));
      if ((hasText || el.matches('input, textarea')) && el.getClientRects().length) {
        const style = getComputedStyle(el);
        if (style.visibility !== 'hidden' && style.fontFamily !== expected) {
          different.push({ element: el.tagName, font: style.fontFamily });
        }
      }
      [...el.children, ...(el.shadowRoot?.children || [])].forEach(visit);
    };
    document.querySelectorAll('.chat, swc-ai-button.action-button').forEach(visit);
    return different;
  });
  expect(mismatches).toEqual([]);
});

test('welcome-only suggestions stay above the composer and return after an icon-only reset', async ({ page }) => {
  await openPoc(page);
  await expect(page.locator('.chat dialog')).toHaveCSS('transform', 'none');
  const suggestions = page.getByRole('group', { name: 'What would you like to do next?' });
  await expect(page.locator('.chat-mark')).toBeInViewport({ ratio: 1 });
  const reset = page.getByRole('button', { name: 'New chat', exact: true });
  await expect(page.locator('.chat-header swc-action-button.chat-new')).toHaveCount(1);
  await expect(page.locator('.chat-header swc-close-button.chat-close')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Close chat' })).toBeFocused();
  await expect(suggestions).toBeVisible();
  const group = await suggestions.boundingBox();
  const prompt = await page.locator('swc-prompt-field').boundingBox();
  const content = await page.locator('.chat se-dialog [part="content"]').evaluate((el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return {
      x: box.x + parseFloat(style.paddingLeft),
      width: box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    };
  });
  expect(prompt.x).toBeCloseTo(content.x, 1);
  expect(prompt.width).toBeCloseTo(content.width, 1);
  const panel = await page.getByRole('dialog', { name: 'AI Assistant' }).boundingBox();
  const borders = await page.locator('algolia-chat').evaluate((engine) => {
    const slot = engine.shadowRoot.querySelector('slot[name="composer"]');
    if (!slot) { throw new Error('The engine must expose its composer slot.'); }
    const visible = [];
    for (let el = slot.parentElement; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== 'none'
        && style.borderTopColor !== 'rgba(0, 0, 0, 0)') {
        visible.push(style.borderTopColor);
      }
    }
    return visible;
  });
  expect(borders, 'No visible separator should sit above the composer').toEqual([]);
  expect(panel.y + panel.height - prompt.y - prompt.height).toBeLessThanOrEqual(48);
  expect(prompt.y - group.y - group.height).toBeGreaterThanOrEqual(0);
  expect(prompt.y - group.y - group.height).toBeLessThanOrEqual(32);
  await ask(page, 'Explain tokens.', 1);
  await expect(suggestions).not.toBeVisible();
  await answer(page, 0, 'Tokens name design decisions.');
  await expect(suggestions).not.toBeVisible();
  await reset.click();
  await expect(suggestions).toBeVisible();
  await expect(page.locator('.chat-mark')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.chat-answer')).toHaveCount(0);
  const newGroup = await suggestions.boundingBox();
  const newPrompt = await page.locator('swc-prompt-field').boundingBox();
  expect(newPrompt.y - newGroup.y - newGroup.height).toBeLessThanOrEqual(32);
  await expect(page.locator('swc-prompt-field [slot="legal"]')).toContainText('Live Algolia preview.');
});

test('keeps streaming while hidden and reopens the same engine without another request', async ({ page }) => {
  await openPoc(page);
  await ask(page, 'Explain tokens.', 1);
  await answer(page, 0, 'First part', { finish: false });
  await expect(page.locator('.chat-answer')).toHaveText('First part');
  await page.getByRole('textbox', { name: 'Message Spectrum AI' }).fill('Keep this draft.');
  await page.getByRole('button', { name: 'Close chat' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await answer(page, 0, ' and the rest.');
  expect(await page.evaluate(() => window.pocTransport.requests[0].aborted)).toBe(false);
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.chat-answer')).toHaveText('First part and the rest.');
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toHaveValue('Keep this draft.');
  await expect(page.locator('algolia-chat')).toHaveCount(1);
  expect(await page.evaluate(() => window.pocTransport.requests.length)).toBe(1);
  expect(runtimeRequests).toHaveLength(1);
});

test('response status follows real steps through streaming and keeps a collapsed completion summary', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openPoc(page);
  await expect(page.locator('swc-response-status')).toHaveCount(0);
  await ask(page, 'Explain tokens.', 1);
  const status = page.locator('swc-response-status');
  const steps = status.locator('swc-response-status-step');
  await expect(status).toBeVisible();
  await expect(status).toHaveAttribute('status', 'active');
  await expect(steps).toHaveCount(1);
  const loader = status.locator('swc-pixel-loader');
  await expect(loader).toBeVisible();
  await expect.poll(() => loader.evaluate((element) => (
    element.shadowRoot.getAnimations({ subtree: true }).some((animation) => animation.playState === 'running')
  ))).toBe(true);

  await page.evaluate(() => window.pocTransport.emit(0, [
    { type: 'tool-input-available', toolCallId: 'status-search', toolName: 'search_catalogue', input: {} },
  ]));
  await expect(steps).toHaveCount(2);
  await expect(steps.first()).toHaveAttribute('status', 'active');
  await expect(steps.first()).toContainText(/search/i);
  await page.evaluate(() => window.pocTransport.emit(0, [
    { type: 'tool-output-available', toolCallId: 'status-search', output: { hits: [] } },
  ]));
  await expect(steps.first()).toHaveAttribute('status', 'complete');
  await answer(page, 0, 'Tokens are named design values.', { finish: false });
  await expect(page.locator('.chat-answer')).toHaveText('Tokens are named design values.');
  await expect(status).toHaveAttribute('status', 'active');
  await expect(steps.last()).toHaveAttribute('status', 'active');
  await expect(loader).toBeVisible();
  await expect(status.getByRole('button').first()).toHaveAttribute('aria-expanded', 'true');
  const activeScan = await new AxeBuilder({ page }).include('.chat')
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(activeScan.violations).toEqual([]);

  await page.evaluate(() => window.pocTransport.finish(0));
  await expect(status).toHaveAttribute('status', 'complete');
  const summary = status.getByRole('button', { name: 'Response complete', exact: true });
  await expect(summary).toHaveAttribute('aria-expanded', 'false');
  await expect(loader).toHaveCount(0);
  await expect(status.locator('swc-response-status-step[status="active"]')).toHaveCount(0);
  await summary.focus();
  await summary.press('Enter');
  await expect(summary).toHaveAttribute('aria-expanded', 'true');
  await expect(steps.first()).toBeVisible();
  await summary.press('Enter');
  await expect(summary).toHaveAttribute('aria-expanded', 'false');
  await ask(page, 'How do I use them?', 2);
  await expect(status).toHaveCount(2);
  await expect(status.first()).toHaveAttribute('status', 'complete');
  await expect(status.first().getByRole('button').first()).toHaveAttribute('aria-expanded', 'false');
  await expect(status.last()).toHaveAttribute('status', 'active');
  await answer(page, 1, 'Use the named values.');
  await expect(status.last()).toHaveAttribute('status', 'complete');
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await expect(status).toHaveCount(0);
});

test('response status respects reduced motion while waiting for the agent', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPoc(page);
  await ask(page, 'Explain tokens.', 1);
  const status = page.locator('swc-response-status');
  const loader = status.locator('swc-pixel-loader');
  await expect(loader).toBeVisible();
  await expect.poll(() => loader.evaluate((element) => {
    const animations = element.shadowRoot.getAnimations({ subtree: true });
    return animations.length > 0 && animations.every((animation) => (
      animation.effect.getKeyframes().every((frame) => !frame.translate && !frame.scale)
    ));
  })).toBe(true);
  await answer(page, 0, 'Use named values.');
  await expect(status).toHaveAttribute('status', 'complete');
  await expect(loader).toHaveCount(0);
});

for (const [name, error] of [
  ['errorText', { errorText: 'Authentication failed for the model provider.' }],
  ['JSON errorText', {
    errorText: JSON.stringify({
      message: 'Authentication failed for the model provider. Please check your API credentials.',
      type: 'AuthorizationError',
      statusCode: 401,
    }),
  }],
  ['message', { message: 'Authentication failed for the model provider.' }],
  ['error', { error: { message: 'Authentication failed for the model provider.' } }],
]) {
  test(`an HTTP 200 stream with ${name} shows the provider error and supports retry`, async ({ page }) => {
    await openPoc(page);
    await ask(page, 'Explain tokens.', 1);
    await expect(page.locator('swc-response-status')).toHaveAttribute('status', 'active');
    await page.evaluate((fields) => {
      window.pocTransport.emit(0, [{ type: 'error', ...fields }]);
      window.pocTransport.finish(0);
    }, error);
    await expect(page.getByRole('alert')).toContainText('Authentication failed for the model provider');
    await expect(page.locator('swc-response-status')).not.toBeVisible();
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.pocTransport.requests.length)).toBe(2);
    await answer(page, 1, 'Recovered answer.');
    await expect(page.locator('.chat-answer')).toHaveText('Recovered answer.');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('swc-response-status')).toHaveAttribute('status', 'complete');
  });
}

test('Stop cancels the real engine request and leaves the partial answer usable', async ({ page }) => {
  await openPoc(page);
  await ask(page, 'Explain tokens.', 1);
  await answer(page, 0, 'Partial answer.', { finish: false });
  await expect(page.locator('.chat-answer')).toHaveText('Partial answer.');
  const prompt = page.getByRole('textbox', { name: 'Message Spectrum AI' });
  await expect(prompt).toBeEnabled();
  await prompt.fill('A draft for later.');
  await prompt.press('Enter');
  expect(await page.evaluate(() => window.pocTransport.requests.length)).toBe(1);
  await page.getByRole('button', { name: 'Stop generating', exact: true }).click({ timeout: 5000 });
  await expect.poll(() => page.evaluate(() => window.pocTransport.requests[0].aborted)).toBe(true);
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeVisible();
  await expect(prompt).toBeEnabled();
  await expect(prompt).toHaveValue('A draft for later.');
  await expect(page.locator('.chat-answer')).toHaveText('Partial answer.');
  await expect(page.locator('swc-response-status')).toHaveAttribute('status', 'stopped');
  await expect(page.locator('swc-response-status swc-pixel-loader')).toHaveCount(0);
  await expect(page.locator('swc-response-status').getByRole('button').first()).toHaveAttribute('aria-expanded', 'false');
});

test('New chat cancels generation and clears engine context before another question', async ({ page }) => {
  await openPoc(page);
  await ask(page, 'Discard this question.', 1);
  await answer(page, 0, 'Discard this partial answer.', { finish: false });
  await expect(page.locator('.chat-answer')).toHaveText('Discard this partial answer.');
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.pocTransport.requests[0].aborted)).toBe(true);
  await expect(page.locator('.chat-answer')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ask Spectrum.' })).toBeVisible();
  await ask(page, 'Start fresh.', 2);
  expect(await page.evaluate(() => window.pocTransport.requests[1].messages)).toEqual([
    { role: 'user', parts: [{ type: 'text', text: 'Start fresh.' }] },
  ]);
  await answer(page, 1, 'A fresh answer.');
  await expect(page.locator('.chat-answer')).toHaveText('A fresh answer.');
});

test('renders a service failure and retries through the engine action', async ({ page }) => {
  await openPoc(page);
  await page.evaluate(() => { window.pocTransport.nextStatus = 403; });
  await ask(page, 'Explain tokens.', 1);
  await expect(page.getByRole('alert')).toContainText('403');
  await expect(page.locator('swc-response-status')).not.toBeVisible();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.pocTransport.requests.length)).toBe(2);
  await expect(page.locator('swc-response-status')).toHaveAttribute('status', 'active');
  await answer(page, 1, 'Recovered answer.');
  await expect(page.locator('.chat-answer').last()).toHaveText('Recovered answer.');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('swc-response-status')).toHaveAttribute('status', 'complete');
});

test('preserves host styles and panel-local Escape after embedding the engine', async ({ page }) => {
  const styles = () => page.evaluate(() => {
    const rootStyle = getComputedStyle(document.documentElement);
    return {
      font: rootStyle.fontSize,
      family: rootStyle.fontFamily,
      background: rootStyle.backgroundColor,
      scheme: rootStyle.colorScheme,
    };
  });
  const before = await styles();
  await openPoc(page);
  expect(await styles()).toEqual(before);
  const background = page.getByRole('link', { name: 'Background link' });
  await background.focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(background).toBeFocused();
  await page.getByRole('button', { name: 'Close chat' }).focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask Spectrum AI' })).toBeFocused();
  expect(await styles()).toEqual(before);
});
