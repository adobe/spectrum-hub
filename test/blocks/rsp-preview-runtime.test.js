import { expect } from '@esm-bundle/chai';

let buildRspRuntime;
let manifest;

const button = {
  component: 'button',
  componentTitle: 'Button',
  runtimeSource: 's2',
  snippetMarkup: '<Button>Save</Button>',
};

describe('unused pinned RSP preview runtime', () => {
  before(async () => {
    const [runtime, data] = await Promise.all([
      import('../../deps/rsp/playground/build-preview-runtime.js'),
      fetch('/deps/rsp/playground/runtime-manifest.json').then((response) => response.json()),
    ]);
    ({ buildRspRuntime } = runtime);
    manifest = data;
  });

  it('groups S2 exports and provider in one pinned module and selects their styles', () => {
    const runtime = buildRspRuntime(button, manifest);
    expect(runtime.imports).to.deep.equal(manifest.sources.s2.imports);
    expect(runtime.modules).to.have.length(1);
    expect(runtime.modules[0].url).to.contain(`@react-spectrum/s2@${manifest.sources.s2.packageVersion}`);
    expect(runtime.modules[0].url).to.contain(`react@${manifest.sources.s2.reactVersion}`);
    expect(runtime.modules[0].exports.map(({ name }) => name)).to.include.members(['Button', 'Provider', 'Text']);
    expect(runtime.styles.some((url) => url.endsWith('/Button.css'))).to.be.true;
    expect(runtime.styles.some((url) => url.endsWith('/Provider.css'))).to.be.true;
  });

  it('externalizes AI S2 imports to the same module as the surrounding provider', () => {
    const runtime = buildRspRuntime({
      component: 'response-status-title',
      componentTitle: 'ResponseStatusTitle',
      runtimeSource: 'ai',
      snippetMarkup: '<ResponseStatus><ResponseStatusTitle>Done</ResponseStatusTitle></ResponseStatus>',
    }, manifest);
    const s2 = runtime.modules.find(({ url }) => url.includes('/s2@'));
    const ai = runtime.modules.find(({ url }) => url.includes('/ai@'));
    expect(ai.url).to.contain(`ai@${manifest.sources.ai.packageVersion}`);
    expect(ai.url).to.contain('external=@react-spectrum/s2');
    expect(runtime.importMap['@react-spectrum/s2']).to.equal(s2.url);
    expect(runtime.importMap['@react-spectrum/s2/Icon']).to.equal(s2.url);
    expect(s2.exports.map(({ name }) => name)).to.include.members(['Provider', 'IconContext']);
    expect(runtime.importMap['@react-spectrum/s2/icons/CheckmarkCircle']).to.contain('external=@react-spectrum/s2');
    expect(runtime.styles.some((url) => url.endsWith('/ResponseStatus.css'))).to.be.true;
  });

  it('keeps PixelLoader on its pinned loader entry point', () => {
    const runtime = buildRspRuntime({
      component: 'pixel-loader',
      componentTitle: 'PixelLoader',
      runtimeSource: 'ai',
      snippetMarkup: '<PixelLoader />',
    }, manifest);
    expect(runtime.modules.some(({ url }) => url.includes(`/ai@${manifest.sources.ai.packageVersion}/loader?`))).to.be.true;
  });

  it('includes required trigger exports and excludes native tags from imports', () => {
    const runtime = buildRspRuntime({
      component: 'tooltip',
      componentTitle: 'Tooltip',
      runtimeSource: 's2',
      snippetMarkup: '<Tooltip><strong>Help</strong></Tooltip>',
    }, manifest);
    const names = runtime.modules[0].exports.map(({ name }) => name);
    expect(names).to.include.members(['Tooltip', 'TooltipTrigger', 'Button']);
    expect(names).not.to.include('strong');
  });

  it('bundles illustrations while sharing their S2 context instead of importing CSS as modules', () => {
    const runtime = buildRspRuntime({
      component: 'illustrated-message',
      componentTitle: 'IllustratedMessage',
      runtimeSource: 's2',
      snippetMarkup: '<IllustratedMessage><ImageIllustration /></IllustratedMessage>',
    }, manifest);
    const shared = runtime.modules[0];
    expect(shared.exports, 'shared S2 exports').to.be.an('array');
    expect(shared.exports.map(({ name }) => name))
      .to.include.members(['IllustratedMessage', 'IllustrationContext', 'createIllustration']);
    const illustration = runtime.modules.find(({ name }) => name === 'ImageIllustration');
    expect(illustration.exportName).to.equal('default');
    expect(new URL(illustration.url).searchParams.has('bundle')).to.be.true;
    expect(new URL(illustration.url).searchParams.get('external'))
      .to.equal('@react-spectrum/s2/icons/Icon.mjs');
    expect(runtime.importMap['@react-spectrum/s2/icons/Icon.mjs']).to.equal(shared.url);
    const ai = buildRspRuntime({
      component: 'chat',
      componentTitle: 'Chat',
      runtimeSource: 'ai',
      snippetMarkup: '<Chat><ImageIllustration /></Chat>',
    }, manifest);
    expect(ai.importMap['@react-spectrum/s2/icons/Icon.mjs']).to.equal(ai.modules[0].url);
  });

  it('rejects missing exports or incompatible pins instead of discovering latest versions', () => {
    expect(() => buildRspRuntime({ ...button, componentTitle: 'NotAnExport' }, manifest))
      .to.throw('NotAnExport');
    const incompatible = structuredClone(manifest);
    incompatible.sources.ai.dependencies['@react-spectrum/s2'] = '0.0.1';
    expect(() => buildRspRuntime({ ...button, runtimeSource: 'ai' }, incompatible))
      .to.throw('versions');
    expect(() => buildRspRuntime(button, { schemaVersion: 2 })).to.throw('schema');
  });
});
