import { test, expect } from './page-errors.js';

test('SWC showcase composes its demo and component examples', async ({ page }) => {
  const path = '/deps/swc/components/deps-components.html';
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });

  expect(response, `${path} should return a document response`).not.toBeNull();
  expect(response.ok(), `${path} returned ${response.status()}`).toBe(true);

  for (const selector of [
    'body[data-ready="true"]',
    '#chat-thread swc-conversation-turn:defined',
    '#chat-prompt:defined',
    '#component-examples swc-tabs:defined',
    '#tooltip-example se-button:defined',
    '#badge-example swc-badge:defined',
    '#close-button-example swc-close-button:defined',
  ]) {
    await expect(page.locator(selector).first()).toBeVisible();
  }
});
