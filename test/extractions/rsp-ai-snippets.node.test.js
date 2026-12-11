import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from 'node-html-parser';
import { resolveRspComponentName } from '../../deps/rsp/playground/pascal-case.js';

const documentedStaticExamples = [
  'ai-button', 'alert', 'attach-file-menu-item', 'attachment-grid', 'attachment-grid-item',
  'attachment-preview', 'chat', 'execution-trace', 'execution-trace-item',
  'insert-menu-button', 'insert-text-menu-item', 'insert-token-menu-item',
  'message-feedback', 'message-source', 'message-suggestion', 'message-suggestion-list',
  'pixel-loader', 'prompt-field', 'prompt-field-attachment-list',
  'prompt-field-submit-button', 'prompt-field-toolbar', 'prompt-token-field',
  'response-status', 'response-status-panel', 'response-status-title',
  'source-list', 'source-list-item', 'thread', 'thread-item', 'user-message',
];

describe('documented RSP AI static snippets', () => {
  for (const slug of documentedStaticExamples) {
    it(`provides a self-contained ${slug} composition with its real export`, async () => {
      const source = await readFile(new URL(`../../deps/rsp/playground/snippets/${slug}.jsx`, import.meta.url), 'utf8');
      const root = parse(source);
      const tags = root.querySelectorAll('*').map((node) => node.rawTagName);
      assert.ok(tags.includes(resolveRspComponentName(slug)), `Missing ${resolveRspComponentName(slug)} target`);
      assert.ok(!source.includes('ai-component-helpers/'));
      assert.ok(!source.includes('onPress=') && !source.includes('onAction='));
      assert.ok(!source.includes('https://images.unsplash.com'));
    });
  }
});
