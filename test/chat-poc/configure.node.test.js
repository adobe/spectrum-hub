import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../../tools/chat/configure.js', import.meta.url));
function fixture(t, envContent) {
  const cwd = mkdtempSync(join(tmpdir(), 'hub-chat-config-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'blocks/chat'), { recursive: true });
  writeFileSync(join(cwd, '.env'), envContent);
  const output = join(cwd, 'blocks/chat/chat.local.json');
  writeFileSync(output, 'previous configuration', { mode: 0o600 });
  const env = { ...process.env };
  delete env.ALGOLIA_SEARCH_API_KEY;
  return {
    output,
    run: () => spawnSync(process.execPath, ['--env-file=.env', script], {
      cwd, env, encoding: 'utf8',
    }),
  };
}

test('generates complete local configuration without an example file or logged credentials', (t) => {
  const searchKey = 'dummy-search-key';
  const writeKey = 'dummy-write-key';
  const { output, run } = fixture(t, `ALGOLIA_SEARCH_API_KEY=${searchKey}\nALGOLIA_WRITE_API_KEY=${writeKey}\n`);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(readFileSync(output, 'utf8'));
  assert.deepEqual(Object.keys(config).sort(), ['agentId', 'apiKey', 'appId', 'indexName', 'runtimeUrl']);
  assert.equal(config.apiKey, searchKey);
  for (const value of Object.values(config)) {
    assert.ok(typeof value === 'string' && value.trim(), 'Connection fields must be nonempty strings.');
  }
  assert.equal(new URL(config.runtimeUrl).hostname, 'localhost');
  assert.equal(statSync(output).mode.toString(8).slice(-3), '600');
  assert.ok(!`${result.stdout}${result.stderr}`.includes(searchKey));
  assert.ok(!`${result.stdout}${result.stderr}`.includes(writeKey));
});

for (const value of ['', 'ALGOLIA_SEARCH_API_KEY="   "\n']) {
  test(`rejects ${value ? 'blank' : 'missing'} search key without overwriting local configuration`, (t) => {
    const { output, run } = fixture(t, value);
    const result = run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /ALGOLIA_SEARCH_API_KEY must be nonempty/);
    assert.equal(readFileSync(output, 'utf8'), 'previous configuration');
  });
}
