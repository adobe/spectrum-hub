import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { NONE_OPTION } from '../../deps/shared/playground/unset-control-options.js';
import { NO_ICON } from '../../deps/shared/playground/icon-options.js';

let init;

describe('unused RSP preview adapter', () => {
  let ownerDocument;
  let mount;
  let render;
  let unmount;
  let createRoot;
  let loadModule;
  let components;
  let runtime;
  let reportError;
  let reportDiagnostic;
  let preference;
  let adapter;

  before(async () => {
    ({ init } = await import('../../deps/rsp/playground/rsp-preview.js'));
  });

  beforeEach(() => {
    ownerDocument = document.implementation.createHTMLDocument('Preview');
    mount = ownerDocument.createElement('div');
    ownerDocument.body.append(mount);
    render = sinon.spy();
    unmount = sinon.spy();
    createRoot = sinon.stub().returns({ render, unmount });
    components = Object.fromEntries([
      'Provider', 'Text', 'Button', 'Tooltip', 'TooltipTrigger', 'SelectBoxGroup', 'ResponseStatus',
      'ResponseStatusTitle', 'Chat', 'PixelLoader', 'Divider', 'ToastContainer',
    ].map((name) => [name, function Component() {}]));
    components.ToastQueue = { info: sinon.spy() };
    const modules = {
      react: {
        createElement: (type, props, ...children) => ({ type, props, children }),
        Fragment: Symbol('Fragment'),
      },
      reactDom: { createRoot },
      components,
    };
    loadModule = sinon.stub().callsFake(async (url) => modules[url]);
    runtime = {
      imports: { react: 'react', reactDom: 'reactDom' },
      modules: [{ url: 'components', exports: Object.keys(components).map((name) => ({ name, exportName: name })) }],
      styles: ['https://example.test/preview.css'],
      importMap: { '@react-spectrum/s2': 'components' },
    };
    reportError = sinon.spy();
    reportDiagnostic = sinon.spy();
    preference = Object.assign(new EventTarget(), { matches: false });
  });

  afterEach(() => {
    adapter?.destroy();
    adapter = null;
    sinon.restore();
  });

  async function start(model = {}) {
    adapter = await init({
      model: {
        component: 'button',
        componentTitle: 'Button',
        propsTitle: 'Button',
        snippetMarkup: '<Button>Authored</Button>',
        values: {},
        ...model,
      },
      runtime,
      mount,
      loadModule,
      reportError,
      reportDiagnostic,
      ownerDocument,
      media: () => preference,
    });
  }

  const tree = () => render.lastCall.args[0];
  const inner = () => tree().children[0];

  it('preserves typed props, controlled text, unset values, icons and static-color hooks', async () => {
    await start({
      snippetMarkup: `<Button size="{24}" isDisabled="{false}"
      styles='{{"fontWeight":700}}'>Authored</Button>`,
    });
    expect(inner().props).to.include({ size: 24, isDisabled: false, children: 'Authored' });
    expect(inner().props.styles).to.deep.equal({ fontWeight: 700 });
    adapter.update({ property: 'label', value: 'Save' });
    expect(inner().props.children).to.equal('Save');
    adapter.update({ property: 'staticColor', value: 'white' });
    expect(mount.getAttribute('static-color')).to.equal('white');
    adapter.update({ property: 'staticColor', value: NONE_OPTION });
    expect(inner().props).not.to.have.property('staticColor');
    expect(mount.hasAttribute('static-color')).to.be.false;
    adapter.update({ property: 'icon', value: 'search' });
    expect(inner().props.children[0].type).to.equal('svg');
    adapter.update({ property: 'icon', value: NO_ICON });
    expect(inner().props.children).to.equal('Save');
  });

  it('normalizes initial control aliases and omits unset choices before the first render', async () => {
    await start({ values: { label: 'Initial label', staticColor: NONE_OPTION, icon: NO_ICON } });
    expect(inner().props.children).to.equal('Initial label');
    expect(inner().props).not.to.have.property('staticColor');
    expect(inner().props).not.to.have.property('icon');
  });

  it('renders the selected export when no authored fragment is available', async () => {
    await start({ snippetMarkup: null, values: { label: 'Save' } });
    expect(inner().type).to.equal(components.Button);
    expect(inner().props.children).to.equal('Save');
  });

  it('updates composite target content without discarding authored children when toggling icons', async () => {
    await start({ snippetMarkup: '<Button><Text>Authored</Text></Button>' });
    expect(inner().children[0].type).to.equal(components.Text);
    adapter.update({ property: 'icon', value: 'search' });
    expect(inner().children).to.have.length(0);
    expect(inner().props.children[0].type).to.equal('svg');
    expect(inner().props.children[1].children[0].type).to.equal(components.Text);
    adapter.update({ property: 'icon', value: NO_ICON });
    expect(inner().props.children.children[0].type).to.equal(components.Text);
    adapter.update({ property: 'label', value: 'Save' });
    expect(inner().props.children).to.equal('Save');
    expect(inner().children).to.have.length(0);
  });

  it('preserves AI ancestors, siblings, native markup and a nested update target', async () => {
    await start({
      component: 'response-status-title',
      componentTitle: 'ResponseStatusTitle',
      propsTitle: 'ResponseStatusTitle',
      runtimeSource: 'ai',
      snippetMarkup: `<ResponseStatus status="success"><ResponseStatusTitle>Done</ResponseStatusTitle>
        <div aria-hidden="{true}">Details <strong>retained</strong></div><PixelLoader /></ResponseStatus>`,
      values: { children: 'Controlled' },
    });
    expect(inner().type).to.equal(components.ResponseStatus);
    expect(inner().props.status).to.equal('success');
    expect(inner().children[0].props.children).to.equal('Controlled');
    expect(inner().children[1].type).to.equal('div');
    expect(inner().children[1].props['aria-hidden']).to.equal(true);
    expect(inner().children[2].type).to.equal(components.PixelLoader);
    adapter.update({ property: 'children', value: 'Changed' });
    expect(inner().children[0].props.children).to.equal('Changed');
  });

  it('preserves mixed text and native children without flattening a composite root', async () => {
    await start({
      component: 'chat',
      componentTitle: 'Chat',
      propsTitle: 'Chat',
      runtimeSource: 'ai',
      snippetMarkup: '<Chat>Before <strong>highlight</strong> after</Chat>',
    });
    expect(inner().children).to.deep.equal([
      'Before ', { type: 'strong', props: {}, children: ['highlight'] }, ' after',
    ]);
  });

  it('routes overlay configuration to its trigger without moving tooltip content', async () => {
    await start({
      component: 'tooltip',
      componentTitle: 'Tooltip',
      propsTitle: 'TooltipTrigger',
      snippetMarkup: '<Tooltip>Help</Tooltip>',
      values: { delay: 50 },
    });
    expect(inner().type).to.equal(components.TooltipTrigger);
    expect(inner().props.delay).to.equal(50);
    expect(inner().children[1].props.children).to.equal('Help');
    adapter.update({ property: 'delay', value: 100 });
    expect(inner().props.delay).to.equal(100);
    expect(inner().children[1].props.children).to.equal('Help');
  });

  it('keeps toast controls on the container and dispatches its sibling button to the queue', async () => {
    await start({
      component: 'toast',
      componentTitle: 'ToastContainer',
      snippetMarkup: '<ToastContainer />',
      values: { placement: 'top' },
    });
    expect(inner().children[1].type).to.equal(components.ToastContainer);
    expect(inner().children[1].props.placement).to.equal('top');
    inner().children[0].props.onPress();
    expect(components.ToastQueue.info.calledOnce).to.be.true;
  });

  it('retains a real label prop rather than replacing authored children', async () => {
    await start({ hasRealLabelProp: true, values: { label: 'Accessible label' } });
    expect(inner().props).to.include({ label: 'Accessible label', children: 'Authored' });
  });

  it('applies initial static color and swaps divider sizing with orientation', async () => {
    await start({
      component: 'divider',
      componentTitle: 'Divider',
      propsTitle: 'Divider',
      snippetMarkup: '<Divider orientation="vertical" staticColor="white" />',
    });
    expect(mount.style.height).to.equal('10rem');
    expect(mount.getAttribute('static-color')).to.equal('white');
    adapter.update({ property: 'orientation', value: 'horizontal' });
    expect(mount.style.height).to.equal('');
    expect(mount.hasAttribute('data-vertical-divider')).to.be.false;
  });

  it('lets vertical select-box content determine the mount height', async () => {
    await start({
      component: 'select-box',
      componentTitle: 'SelectBoxGroup',
      propsTitle: 'SelectBoxGroup',
      snippetMarkup: null,
      values: { orientation: 'vertical' },
    });
    expect(mount.style.height).to.equal('');
    expect(mount.hasAttribute('data-vertical-divider')).to.be.false;
  });

  it('follows forced/system themes and releases styles, maps, media and the root once', async () => {
    await start();
    adapter.updateTheme('dark');
    expect(tree().props.colorScheme).to.equal('dark');
    adapter.updateTheme(null);
    preference.matches = true;
    preference.dispatchEvent(new Event('change'));
    expect(tree().props.colorScheme).to.equal('dark');
    adapter.destroy();
    const count = render.callCount;
    preference.dispatchEvent(new Event('change'));
    adapter.destroy();
    expect(render.callCount).to.equal(count);
    expect(unmount.calledOnce).to.be.true;
    expect(ownerDocument.head.querySelector('link, script')).to.equal(null);
  });

  it('reports asynchronous React errors and stylesheet failures through the shell callbacks', async () => {
    await start();
    createRoot.firstCall.args[1].onUncaughtError(new Error('React failed'));
    expect(reportError.firstCall.args[0]).to.equal('render');
    expect(reportError.firstCall.args[1].message).to.equal('React failed');
    ownerDocument.head.querySelector('link').dispatchEvent(new Event('error'));
    expect(reportError.secondCall.args[0]).to.equal('stylesheet-load');
  });

  it('rejects invalid fragments and missing exports rather than mounting a partial tree', async () => {
    for (const [snippetMarkup, phase] of [
      ['<Button>', 'fragment-parse'],
      ['<Button><Unknown /></Button>', 'mount'],
      ['<Button styles="{{broken}}" />', 'fragment-parse'],
    ]) {
      let caught;
      try {
        await start({ snippetMarkup });
      } catch (error) {
        caught = error;
      }
      expect(caught).to.be.instanceOf(Error);
      expect(caught.phase).to.equal(phase);
      expect(ownerDocument.head.querySelector('link, script')).to.equal(null);
    }
    expect(unmount.callCount).to.be.at.most(1);
  });

  it('rejects failed imports and missing declared exports without leaving an import map', async () => {
    const failure = new Error('Package unavailable');
    loadModule.withArgs('components').rejects(failure);
    let caught;
    try {
      await start();
    } catch (error) { caught = error; }
    expect(caught).to.include({ phase: 'runtime-import', message: 'Package unavailable' });
    expect(caught.cause).to.equal(failure);
    expect(ownerDocument.head.querySelector('link, script')).to.equal(null);
    loadModule.withArgs('components').resolves({ Provider: components.Provider });
    try {
      await start();
    } catch (error) { caught = error; }
    expect(caught).to.include({ phase: 'runtime-import', message: 'Missing runtime export: Text.' });
    expect(ownerDocument.head.querySelector('link, script')).to.equal(null);
    expect(createRoot.called).to.be.false;
  });

  it('tags a missing prepared runtime without attempting imports', async () => {
    runtime = null;
    let caught;
    try {
      await start();
    } catch (error) {
      caught = error;
    }
    expect(caught).to.include({
      phase: 'runtime-import', message: 'A prepared pinned RSP runtime is required.',
    });
    expect(loadModule.called).to.be.false;
  });

  it('releases resources if rendering throws during initialization', async () => {
    render = sinon.stub().throws(new Error('Synchronous render failed'));
    createRoot.returns({ render, unmount });
    let caught;
    try {
      await start();
    } catch (error) {
      caught = error;
    }
    expect(caught).to.include({ phase: 'mount', message: 'Synchronous render failed' });
    expect(unmount.calledOnce).to.be.true;
    expect(ownerDocument.head.querySelector('link, script')).to.equal(null);
  });
});
