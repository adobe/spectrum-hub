import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const runtimePath = process.env.SPECTRUM_CHAT_RUNTIME;
if (!runtimePath) {
  throw new Error('Set SPECTRUM_CHAT_RUNTIME to the approved local spectrum-chat/public/widget-bundles/algolia-chat.js artifact. This suite never downloads or vendors it.');
}
const runtime = readFileSync(resolve(runtimePath));
const runtimeHash = createHash('sha256').update(runtime).digest('hex');
const root = new URL('../../', import.meta.url);
const origin = 'https://chat-poc.test';
const fixture = readFileSync(new URL('../a11y/fixtures/chat.html', import.meta.url));
const welcome = '<div><h1>Ask about Spectrum.</h1></div><div><ul>'
  + '<li>What is Spectrum?</li><li>How do I use tokens?</li>'
  + '<li>Where do I start?</li></ul></div>';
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

test.beforeEach(async ({ page }, testInfo) => {
  unexpected = [];
  runtimeRequests = [];
  pageErrors = [];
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
    if (url.origin !== origin) {
      unexpected.push(url.href);
      await route.abort('blockedbyclient');
      return;
    }
    if (url.pathname === '/test/chat-poc/fixture.html') {
      await route.fulfill({ contentType: 'text/html', body: fixture });
    } else if (url.pathname === '/__poc/algolia-chat.js') {
      runtimeRequests.push(url.pathname);
      await route.fulfill({ contentType: 'text/javascript', body: runtime });
    } else if (url.pathname === '/fragments/nav/ai-chat-header') {
      await route.fulfill({
        contentType: 'text/html',
        body: '<main><div><p><a href="/">Spectrum</a></p></div>'
          + '<div><ul><li><a href="/tools/widgets/action-button#chat" title="audience:private">'
          + 'Ask Spectrum AI</a></li></ul></div></main>',
      });
    } else if (url.pathname === '/fragments/private/ai-chat.plain.html') {
      await route.fulfill({ contentType: 'text/html', body: welcome });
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
  await page.evaluate(async (path) => {
    const { default: mount } = await import(path);
    await mount();
  }, '/test/chat-poc/mount.js');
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
  expect(await page.evaluate(() => Boolean(customElements.get('algolia-chat')))).toBe(false);
  await openPoc(page);
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toBeEnabled();
  await expect(page.locator('algolia-chat')).toHaveCount(1);
  await expect(page.locator('algolia-chat')).toHaveAttribute('default-open-mode', 'inline');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ask about Spectrum.' })).toBeVisible();
  expect(runtimeRequests).toHaveLength(1);
});

test('prefills suggestions and streams answers with citations and engine-owned context', async ({ page }) => {
  await openPoc(page);
  await page.getByRole('button', { name: 'What is Spectrum?', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toHaveValue('What is Spectrum?');
  expect(await page.evaluate(() => window.pocTransport.requests.length)).toBe(0);
  await ask(page, 'What is Spectrum?', 1);
  await answer(page, 0, 'Spectrum uses **design tokens**.', {
    finish: false,
    sources: [{
      objectID: 'color', title: 'Color', url: 'https://spectrum.adobe.com/page/color/',
    }],
  });
  await expect(page.locator('.poc-answer')).toHaveText('Spectrum uses design tokens.');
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
  await expect(page.locator('.poc-answer').last()).toHaveText('They name reusable design decisions.');
});

test('keeps streaming while hidden and reopens the same engine without another request', async ({ page }) => {
  await openPoc(page);
  await ask(page, 'Explain tokens.', 1);
  await answer(page, 0, 'First part', { finish: false });
  await expect(page.locator('.poc-answer')).toHaveText('First part');
  await page.getByRole('textbox', { name: 'Message Spectrum AI' }).fill('Keep this draft.');
  await page.getByRole('button', { name: 'Close chat' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await answer(page, 0, ' and the rest.');
  expect(await page.evaluate(() => window.pocTransport.requests[0].aborted)).toBe(false);
  await page.getByRole('button', { name: 'Ask Spectrum AI' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.poc-answer')).toHaveText('First part and the rest.');
  await expect(page.getByRole('textbox', { name: 'Message Spectrum AI' })).toHaveValue('Keep this draft.');
  await expect(page.locator('algolia-chat')).toHaveCount(1);
  expect(await page.evaluate(() => window.pocTransport.requests.length)).toBe(1);
  expect(runtimeRequests).toHaveLength(1);
});

test('Stop cancels the real engine request and leaves the partial answer usable', async ({ page }) => {
  await openPoc(page);
  await ask(page, 'Explain tokens.', 1);
  await answer(page, 0, 'Partial answer.', { finish: false });
  await expect(page.locator('.poc-answer')).toHaveText('Partial answer.');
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
  await expect(page.locator('.poc-answer')).toHaveText('Partial answer.');
});

test('New chat cancels generation and clears engine context before another question', async ({ page }) => {
  await openPoc(page);
  await ask(page, 'Discard this question.', 1);
  await answer(page, 0, 'Discard this partial answer.', { finish: false });
  await expect(page.locator('.poc-answer')).toHaveText('Discard this partial answer.');
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.pocTransport.requests[0].aborted)).toBe(true);
  await expect(page.locator('.poc-answer')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ask about Spectrum.' })).toBeVisible();
  await ask(page, 'Start fresh.', 2);
  expect(await page.evaluate(() => window.pocTransport.requests[1].messages)).toEqual([
    { role: 'user', parts: [{ type: 'text', text: 'Start fresh.' }] },
  ]);
  await answer(page, 1, 'A fresh answer.');
  await expect(page.locator('.poc-answer')).toHaveText('A fresh answer.');
});

test('renders a service failure and retries through the engine action', async ({ page }) => {
  await openPoc(page);
  await page.evaluate(() => { window.pocTransport.nextStatus = 403; });
  await ask(page, 'Explain tokens.', 1);
  await expect(page.getByRole('alert')).toContainText('403');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.pocTransport.requests.length)).toBe(2);
  await answer(page, 1, 'Recovered answer.');
  await expect(page.locator('.poc-answer').last()).toHaveText('Recovered answer.');
  await expect(page.getByRole('alert')).toHaveCount(0);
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
