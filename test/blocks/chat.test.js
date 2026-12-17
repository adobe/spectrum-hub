import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import { getConfig, setConfig } from '../../scripts/ak.js';
import '../../deps/se/se.js';

const WELCOME_PATH = '/fragments/private/ai-chat.plain.html';
const WELCOME = '<div><h2>Ask about <strong>Spectrum</strong>.</h2></div>'
  + '<div><h3>Choose your <strong>next step</strong>.</h3><ul>'
  + '<li>First question?</li><li>Second question?</li><li>Third <em>question</em>?</li>'
  + '</ul></div>';

describe('chat widget', function chatTests() {
  this.timeout(10000);
  let openChat;
  let opener;
  let fetchStub;
  let welcomeFetch;
  const log = sinon.stub();

  before(async () => {
    ({ openChat } = await import('../../blocks/chat/chat.js'));
  });

  beforeEach(() => {
    setConfig({ log });
    fetchStub = sinon.stub(window, 'fetch').callThrough();
    fetchStub.withArgs('/blocks/chat/chat.local.json').resolves(new Response('', { status: 404 }));
    welcomeFetch = fetchStub.withArgs(WELCOME_PATH).resolves(new Response(WELCOME));
    opener = document.createElement('button');
    document.body.append(opener);
  });

  afterEach(() => {
    document.querySelectorAll('se-dialog').forEach((dialog) => dialog.close());
    document.body.replaceChildren();
    fetchStub.restore();
    log.resetHistory();
  });

  it('creates a shared se-dialog on activation without an authored chat block', async () => {
    expect(document.querySelector('.chat')).to.be.null;
    await openChat(opener);
    expect(document.querySelectorAll('.chat se-dialog')).to.have.length(1);
    expect(document.querySelector('se-dialog').open).to.be.true;
    expect(document.querySelector('se-dialog').dataset.state, log.firstCall?.args[0]?.message)
      .to.equal('ready');
  });

  it('renders authored text as an H2 and SWC suggestions without authored HTML', async () => {
    await openChat(opener);
    const welcome = document.querySelector('.chat-welcome');
    expect(Boolean(welcome), 'The fragment supports an H2 greeting and H3 suggestions label').to.be.true;
    expect(welcome.querySelector('h2').textContent).to.equal('Ask about Spectrum.');
    expect([...welcome.querySelectorAll('swc-suggestion-item')].map((item) => item.textContent))
      .to.deep.equal(['First question?', 'Second question?', 'Third question?']);
    expect(welcome.querySelector('strong, em')).to.be.null;
    const label = welcome.querySelector('h3[slot="heading"]');
    expect(Boolean(label), 'The suggestions label is an authored H3').to.be.true;
    expect(label.textContent).to.equal('Choose your next step.');
  });

  it('uses icon-only SWC controls without a separate title or Beta badge', async () => {
    await openChat(opener);
    const reset = document.querySelector('.chat-header swc-action-button.chat-new');
    const close = document.querySelector('.chat-header swc-close-button.chat-close');
    expect(reset).to.exist;
    expect(close).to.exist;
    await Promise.all([reset.updateComplete, close.updateComplete]);
    expect(reset.shadowRoot.querySelector('button').getAttribute('aria-label')).to.equal('New chat');
    expect(reset.shadowRoot.querySelector('button').disabled).to.be.true;
    expect(reset.querySelector('swc-icon-ai-chat-conversation[slot="icon"]')).to.exist;
    expect(close.shadowRoot.querySelector('button').getAttribute('aria-label')).to.equal('Close chat');
    expect(document.querySelector('.chat-title, .chat-beta')).to.be.null;
  });

  it('renders the existing AI mark as a decorative gradient above the greeting', async () => {
    await openChat(opener);
    const mark = document.querySelector('.chat-mark');
    expect(Boolean(mark), 'The decorative AI mark is present').to.be.true;
    expect(mark.getAttribute('aria-hidden')).to.equal('true');
    expect(getComputedStyle(mark).maskImage).to.contain('/img/icons/s2-icon-aimark-20-n.svg');
    expect(getComputedStyle(mark, '::before').backgroundImage).to.contain('radial-gradient');
    expect(mark.compareDocumentPosition(document.querySelector('.chat-welcome h2')))
      .to.equal(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('accepts question paragraph wrappers without truncating extra authored prompts', async () => {
    welcomeFetch.resolves(new Response('<div><h2>Hello.</h2></div><div><h3>Pick a question.</h3><ul>'
      + '<li><p>First?</p></li><li>Second?</li><li>Third?</li><li>Fourth?</li></ul></div>'));
    await openChat(opener);
    expect(document.querySelectorAll('.chat-welcome swc-suggestion-item')).to.have.length(4);
  });

  it('keeps sending disabled and fetches only the private welcome fragment', async () => {
    await openChat(opener);
    const prompt = document.querySelector('swc-prompt-field');
    await prompt.updateComplete;
    expect(prompt.shadowRoot.querySelector('textarea').disabled).to.be.true;
    expect(document.querySelector('.chat-status').textContent).to.contain('not connected');
    expect(document.querySelector('algolia-chat')).to.be.null;
    expect(welcomeFetch.calledOnce).to.be.true;
    expect(fetchStub.getCalls().some(({ args }) => String(args[0]).includes('/fragments/public/')))
      .to.be.false;
  });

  [
    ['missing H2', '<div><p>Hello.</p></div><div><h3>Pick a question.</h3><ul><li>Question?</li></ul></div>'],
    ['missing section divider', '<div><h2>Hello.</h2><ul><li>Question?</li></ul></div>'],
    ['missing questions', '<div><h2>Hello.</h2></div><div></div>'],
    ['missing suggestion label', '<div><h2>Hello.</h2></div><div><ul><li>Question?</li></ul></div>'],
    ['empty suggestion label', '<div><h2>Hello.</h2></div><div><h3> </h3><ul><li>Question?</li></ul></div>'],
    ['a label only inside a list item', '<div><h2>Hello.</h2></div><div><ul><li><h3>Question?</h3></li></ul></div>'],
    ['empty list', '<div><h2>Hello.</h2></div><div><h3>Pick a question.</h3><ul></ul></div>'],
    ['empty question', '<div><h2>Hello.</h2></div><div><h3>Pick a question.</h3><ul><li> </li></ul></div>'],
    ['reversed sections', '<div><ul><li>Question?</li></ul></div><div><h2>Hello.</h2></div>'],
  ].forEach(([name, content]) => {
    it(`shows a notice instead of fallback content for ${name}`, async () => {
      welcomeFetch.resolves(new Response(content));
      await openChat(opener);
      expect(document.querySelector('.chat-welcome') === null, 'Invalid content is not rendered').to.be.true;
      expect(document.querySelector('.chat-content-notice').textContent).to.contain('could not load');
      expect(document.querySelector('.chat-close')).to.exist;
      expect(log.calledOnce).to.be.true;
    });
  });

  it('retries failed welcome content without remounting the dialog', async () => {
    welcomeFetch.onFirstCall().resolves(new Response('', { status: 503 }));
    await openChat(opener);
    const dialog = document.querySelector('se-dialog');
    document.querySelector('.chat-content-notice button').click();
    for (let i = 0; i < 50 && !document.querySelector('.chat-welcome'); i += 1) {
      await new Promise((resolve) => { setTimeout(resolve, 10); });
    }
    expect(document.querySelector('.chat-welcome swc-suggestion-item').textContent).to.equal('First question?');
    expect(document.querySelector('se-dialog')).to.equal(dialog);
    expect(document.querySelector('.chat-content-notice')).to.be.null;
    expect(log.firstCall.args[0].message).to.contain('503');
  });

  it('uses the locale prefix for the private welcome fragment', async () => {
    getConfig().locale.prefix = '/fr';
    const localized = fetchStub.withArgs('/fr/fragments/private/ai-chat.plain.html')
      .resolves(new Response(WELCOME));
    await openChat(opener);
    expect(localized.calledOnce).to.be.true;
  });

  it('reuses one initialized dialog across launchers', async () => {
    const second = document.createElement('button');
    document.body.append(second);
    await Promise.all([openChat(opener), openChat(opener)]);
    const dialog = document.querySelector('se-dialog');
    expect(document.querySelectorAll('.chat se-dialog')).to.have.length(1);
    dialog.close();
    await openChat(second);
    expect(document.querySelector('se-dialog')).to.equal(dialog);
    document.querySelector('.chat-close').click();
    expect(dialog.open).to.be.false;
    expect(welcomeFetch.calledOnce).to.be.true;
  });

  it('does not open chat or fetch private content for anonymous CDN visitors', async () => {
    setConfig({ log, cdnEnv: true });
    await openChat(opener);
    expect(document.querySelector('.chat')).to.be.null;
    expect(welcomeFetch.called).to.be.false;
  });
});
