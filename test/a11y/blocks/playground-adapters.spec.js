import { test, expect } from '../axe-test.js';
import { mockAdapterPackages } from '../playground-adapter-mocks.js';

const FIXTURE = '/test/a11y/fixtures/playground-shell.html';

test.beforeEach(async ({ page }) => {
  await mockAdapterPackages(page);
  await page.goto(FIXTURE);
  await page.waitForFunction(() => window.playgroundHarness);
});

async function addRsp(page, id, model) {
  await page.evaluate(async ({ frameId, previewModel }) => {
    const runtimeModule = '/deps/rsp/playground/build-preview-runtime.js';
    const [{ buildRspRuntime }, manifest] = await Promise.all([
      import(runtimeModule),
      window.playgroundHarness.coordinator.json('/deps/rsp/playground/runtime-manifest.json'),
    ]);
    window.playgroundHarness.add(frameId, {
      model: previewModel, runtime: buildRspRuntime(previewModel, manifest),
    });
  }, { frameId: id, previewModel: { implementation: 'rsp', ...model } });
}

test('real SWC adapter keeps snippet state and copied HTML aligned through control changes', async ({ page }) => {
  await page.evaluate(async () => {
    const markup = await window.playgroundHarness.coordinator.text(
      '/deps/swc/playground/snippets/response-status.html',
    );
    window.playgroundHarness.add('swc', {
      model: { component: 'response-status', implementation: 'swc', snippetMarkup: markup },
    });
  });
  const frame = page.frameLocator('#swc');
  await expect(frame.locator('swc-response-status > [slot="label"]'))
    .toHaveText('Searching repositories for Europe trips');
  await page.evaluate(() => window.playgroundHarness.update('swc', {
    property: 'status', attribute: 'status', value: 'complete',
  }));
  await expect(frame.locator('swc-response-status > [slot="label"]')).toHaveText('Thought for 9 seconds');
  await expect(frame.locator('swc-response-status-step')).toHaveCount(4);
  const copied = await page.evaluate(async () => {
    const snippetModule = '/deps/swc/playground/snippet-state.js';
    const [{ createSnippetStateUpdater }, markup] = await Promise.all([
      import(snippetModule),
      window.playgroundHarness.coordinator.text('/deps/swc/playground/snippets/response-status.html'),
    ]);
    const template = document.createElement('template');
    template.innerHTML = markup;
    const root = template.content.querySelector('swc-response-status');
    root.setAttribute('status', 'complete');
    createSnippetStateUpdater(root)();
    return root.outerHTML;
  });
  expect(copied).toContain('Thought for 9 seconds');
  expect(copied).not.toContain('<script');
  await expect(frame.locator('swc-response-status')).toHaveJSProperty('outerHTML', copied);
});

test('real SWC adapter switches conversation messages without inline script execution', async ({ page }) => {
  await page.evaluate(async () => {
    const snippetMarkup = await window.playgroundHarness.coordinator.text(
      '/deps/swc/playground/snippets/conversation-turn.html',
    );
    window.playgroundHarness.add('turn', {
      model: { component: 'conversation-turn', implementation: 'swc', snippetMarkup },
    });
  });
  await expect(page.frameLocator('#turn').locator('swc-user-message')).toBeVisible();
  await page.evaluate(() => window.playgroundHarness.update('turn', {
    property: 'type', attribute: 'type', value: 'system',
  }));
  await expect(page.frameLocator('#turn').locator('swc-system-message')).toBeVisible();
  await expect(page.frameLocator('#turn').locator('#mount script')).toHaveCount(0);
});

test('real RSP adapter receives typed values in isolated frames and follows themes', async ({ page }) => {
  const model = {
    component: 'button',
    componentTitle: 'Button',
    propsTitle: 'Button',
    runtimeSource: 's2',
    snippetMarkup: '<Button size="{24}"><Text>Authored</Text></Button>',
    values: { label: 'Save' },
  };
  await addRsp(page, 'first', model);
  await addRsp(page, 'second', { ...model, values: { label: 'Second' } });
  await expect(page.frameLocator('#first').getByRole('button')).toHaveText('Save');
  await expect(page.frameLocator('#first').getByRole('button')).toHaveAttribute('data-size', '24');
  await page.evaluate(() => {
    window.playgroundHarness.update('first', { property: 'isDisabled', value: 'yes' });
    document.body.classList.add('dark-scheme');
  });
  await expect(page.frameLocator('#first').getByRole('button')).toBeDisabled();
  await expect(page.frameLocator('#second').getByRole('button')).toBeEnabled();
  await expect(page.frameLocator('#first').locator('[data-scheme]')).toHaveAttribute('data-scheme', 'dark');
  await expect(page.frameLocator('#second').getByRole('button')).toHaveText('Second');
});

test('real AI adapter preserves nested targets and shares its provider context', async ({ page }) => {
  await addRsp(page, 'ai', {
    component: 'response-status-title',
    componentTitle: 'ResponseStatusTitle',
    propsTitle: 'ResponseStatusTitle',
    runtimeSource: 'ai',
    snippetMarkup: `<ResponseStatus status="success"><ResponseStatusTitle>Done</ResponseStatusTitle>
      <div aria-hidden="{true}">Retained details</div><PixelLoader /></ResponseStatus>`,
    values: { children: 'Controlled title' },
  });
  const frame = page.frameLocator('#ai');
  await expect(frame.locator('[data-component="ResponseStatusTitle"]')).toHaveText('Controlled title');
  await expect(frame.locator('[data-component="PixelLoader"]')).toHaveCount(1);
  await page.evaluate(() => window.playgroundHarness.update('ai', {
    property: 'children', value: 'Updated title',
  }));
  await expect(frame.locator('[data-component="ResponseStatusTitle"]')).toHaveText('Updated title');
  await expect(frame.locator('[data-component="ResponseStatus"]')).toHaveAttribute('data-state', 'success');
  await expect(frame.getByRole('alert')).toHaveCount(0);
});

test('adapter stylesheet errors are visible in both the actual shell and its parent', async ({ page }) => {
  await page.route('https://unpkg.com/**', (route) => route.fulfill({ status: 404, body: 'Missing CSS' }));
  await page.evaluate(() => window.playgroundHarness.add('failure', {
    model: {
      component: 'button', implementation: 'swc', snippetMarkup: '<swc-button>Save</swc-button>',
    },
  }));
  await expect(page.frameLocator('#failure').getByRole('alert')).toContainText('stylesheet-load');
  await expect(page.locator('#errors')).toContainText('stylesheet-load');
});

test('malformed RSP fragments retain their error phase in the shell and parent', async ({ page }) => {
  await page.evaluate(() => window.playgroundHarness.add('failure', {
    model: {
      component: 'button', implementation: 'rsp', componentTitle: 'Button', snippetMarkup: '<Button>',
    },
  }));
  await expect(page.frameLocator('#failure').getByRole('alert'))
    .toContainText('Preview unavailable (fragment-parse): Invalid RSP preview fragment.');
  await expect(page.locator('#errors'))
    .toContainText('Preview unavailable (fragment-parse): Invalid RSP preview fragment.');
});

test('RSP module failures retain their error phase in the shell and parent', async ({ page }) => {
  await page.route('https://esm.sh/react@**', (route) => route.fulfill({
    status: 404, body: 'Missing React', headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  await addRsp(page, 'failure', {
    component: 'button',
    componentTitle: 'Button',
    runtimeSource: 's2',
    snippetMarkup: '<Button>Save</Button>',
  });
  await expect(page.frameLocator('#failure').getByRole('alert'))
    .toContainText('Preview unavailable (runtime-import):');
  await expect(page.locator('#errors')).toContainText('Preview unavailable (runtime-import):');
});

test('mounted adapters retain accessible frame content', async ({ page, makeAxeBuilder }, testInfo) => {
  await addRsp(page, 'rsp', {
    component: 'button',
    componentTitle: 'Button',
    propsTitle: 'Button',
    runtimeSource: 's2',
    snippetMarkup: '<Button>Save</Button>',
  });
  await expect(page.frameLocator('#rsp').getByRole('button')).toHaveText('Save');
  const results = await makeAxeBuilder().analyze();
  expect(results.violations).toEqual([]);
  if (testInfo.project.name === 'chromium') {
    await expect(page.frameLocator('#rsp').locator('#mount')).toMatchAriaSnapshot(`
      - button "Save"
    `);
  }
});
