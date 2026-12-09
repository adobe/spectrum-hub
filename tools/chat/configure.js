import { writeFileSync } from 'node:fs';
import process from 'node:process';

const apiKey = process.env.ALGOLIA_SEARCH_API_KEY?.trim();
if (!apiKey) {
  throw new Error('ALGOLIA_SEARCH_API_KEY must be nonempty. Set it in the repository .env file.');
}

const config = {
  appId: '464UXSQJQC',
  apiKey,
  indexName: 'spectrum-docs-public',
  agentId: 'b951d96f-46a1-471e-8e14-77b8b0bd381f',
  runtimeUrl: 'http://localhost:5199/widget-bundles/algolia-chat.js',
};
writeFileSync('blocks/chat/chat.local.json', `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
