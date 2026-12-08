import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';

const path = new URL('../../.github/workflows/extract-figma-components.yml', import.meta.url);
function workflow() {
  assert.ok(existsSync(path), 'An authenticated Figma extraction workflow must exist');
  return readFileSync(path, 'utf8');
}

function step(source, name) {
  const start = source.indexOf(`      - name: ${name}\n`);
  assert.notEqual(start, -1, `Missing workflow step: ${name}`);
  const end = source.indexOf('\n      - ', start + 1);
  return source.slice(start, end === -1 ? undefined : end);
}

describe('authenticated Figma extraction workflow', () => {
  it('runs daily at 08:15 UTC or on manual dispatch with PR publication permissions', () => {
    const source = workflow();
    assert.match(source, /^ {2}schedule:\n {4}- cron: '15 8 \* \* \*'/m);
    assert.match(source, /workflow_dispatch:/);
    assert.match(source, /contents: write/);
    assert.match(source, /pull-requests: write/);
    assert.doesNotMatch(source, /pull_request(?:_target)?:|push:|workflow_run:/);
    assert.ok(!existsSync(new URL('../../.github/workflows/validate-figma-discovery.yml', import.meta.url)));
  });

  it('checks out trusted default-branch code and serializes bot-branch updates', () => {
    const source = workflow();
    assert.match(step(source, 'Check out code'), /uses: actions\/checkout@v4/);
    assert.match(source, /github\.ref_name != github\.event\.repository\.default_branch/);
    assert.match(source, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
    assert.doesNotMatch(source, /persist-credentials: false/);
    assert.match(source, /group: extract-figma-components\n {2}cancel-in-progress: false/);
    assert.match(source, /timeout-minutes: 30/);
    assert.match(source, /BRANCH: chore\/figma-components/);
    assert.match(source, /DEFAULT_BRANCH: \$\{\{ github\.event\.repository\.default_branch \}\}/);
  });

  it('injects the Figma credential only into discovery and rebuilds afterward', () => {
    const source = workflow();
    const discoveryStep = step(source, 'Discover published Figma component sets');
    assert.match(discoveryStep, /FIGMA_TOKEN: \$\{\{ secrets\.FIGMA_TOKEN \}\}/);
    assert.equal(source.match(/secrets\.FIGMA_TOKEN/g)?.length, 1);
    const discovery = source.indexOf('node deps/figma/discover-components.js');
    const builder = source.indexOf('node deps/build-status-index.js');
    assert.ok(discovery >= 0 && builder > discovery);
  });

  it('installs dependencies before validating changed output', () => {
    const source = workflow();
    const install = step(source, 'Install dependencies');
    assert.match(install, /run: npm ci/);
    assert.ok(source.indexOf('npm ci') < source.indexOf('npm run lint:js'));
    assert.ok(source.indexOf('npm ci') < source.indexOf('npm run test:extractions'));
    for (const name of ['Lint extracted output', 'Test extracted output']) {
      assert.match(step(source, name), /if: steps\.stage\.outputs\.changed == 'true'/);
    }
  });

  it('stages only the roster and generated index outputs before detecting changes', () => {
    const source = workflow();
    const stage = step(source, 'Stage extraction output');
    assert.match(stage, /id: stage/);
    assert.match(stage, /git add deps\/figma\/components\.json deps\/status-index\.json deps\/status\/ deps\/impl-component-names\.js\n/);
    assert.match(stage, /if git diff --staged --quiet; then[\s\S]*changed=false[\s\S]*else[\s\S]*changed=true/);
    assert.ok(source.indexOf('node deps/build-status-index.js') < source.indexOf('git add '));
  });

  it('creates or updates one bot PR only for changed output', () => {
    const publish = step(workflow(), 'Commit to a branch and open a PR');
    assert.match(publish, /if: steps\.stage\.outputs\.changed == 'true'/);
    assert.match(publish, /GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/);
    assert.match(publish, /git switch -c "\$BRANCH"[\s\S]*git commit -m [^\n]+[\s\S]*git push --force origin "\$BRANCH"/);
    assert.match(publish, /gh pr list[\s\S]*--head "\$BRANCH"[\s\S]*--base "\$DEFAULT_BRANCH"[\s\S]*--state open/);
    assert.match(publish, /if \[ -n "\$existing" \]; then[\s\S]*gh pr edit "\$existing" --body-file "\$RUNNER_TEMP\/pr-body.md"[\s\S]*else[\s\S]*gh pr create/);
    assert.match(publish, /gh pr create[\s\S]*--base "\$DEFAULT_BRANCH"[\s\S]*--head "\$BRANCH"[\s\S]*--body-file "\$RUNNER_TEMP\/pr-body.md"/);
    const description = step(workflow(), 'Describe what changed');
    assert.match(description, /if: steps\.stage\.outputs\.changed == 'true'/);
    assert.match(description, /> "\$RUNNER_TEMP\/pr-body.md"/);
    assert.match(description, /cat \.github\/PULL_REQUEST_TEMPLATE\.md/);
    assert.doesNotMatch(description, /No lint or test validation was run/);
    assert.doesNotMatch(description, /roster-delta\.js/);
  });

  it('closes stale PRs and removes the bot branch only for unchanged output', () => {
    const cleanup = step(workflow(), 'Close stale PR and remove bot branch when output is unchanged');
    assert.match(cleanup, /if: steps\.stage\.outputs\.changed == 'false'/);
    assert.match(cleanup, /gh pr list[\s\S]*--head "\$BRANCH"[\s\S]*--base "\$DEFAULT_BRANCH"[\s\S]*--state open/);
    assert.match(cleanup, /if \[ -n "\$existing" \]; then[\s\S]*gh pr close "\$existing" --comment/);
    assert.match(cleanup, /if git ls-remote --exit-code --heads origin "\$BRANCH" >\/dev\/null; then[\s\S]*git push origin --delete "\$BRANCH"/);
    assert.match(cleanup, /else\n\s+branch_status=\$\?\n\s+if \[ "\$branch_status" -ne 2 \]; then[\s\S]*exit "\$branch_status"/);
    assert.doesNotMatch(cleanup, /git commit|gh pr create|git push --force/);
  });
});
