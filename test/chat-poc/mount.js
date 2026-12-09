import loadScript from '../../scripts/utils/script.js';

export default async function mount() {
  if (document.querySelector('algolia-chat')) { return; }
  const dialog = document.querySelector('.chat se-dialog');
  if (!dialog) { throw new Error('Open the real Hub chat shell before mounting the local POC.'); }
  if (!customElements.get('algolia-chat')) {
    await loadScript('/__poc/algolia-chat.js').catch((cause) => {
      throw new Error('Could not load the external local POC runtime.', { cause });
    });
  }

  const engine = document.createElement('algolia-chat');
  engine.className = 'chat-body';
  engine.style.overflow = 'hidden';
  engine.setAttribute('app-id', 'local-poc');
  engine.setAttribute('api-key', 'fake-local-search-key');
  engine.setAttribute('index-name', 'local-public-docs');
  engine.setAttribute('default-open-mode', 'inline');
  engine.setAttribute('brand-name', 'Spectrum local feasibility');
  engine.innerHTML = `
    <algolia-agent role="primary" agent-id="local-agent" label="Spectrum Assistant"></algolia-agent>
    <div slot="header"></div>
    <template slot="thread">
      <swc-conversation-thread data-algolia-items></swc-conversation-thread>
    </template>
    <template slot="message">
      <swc-conversation-turn type="user">
        <swc-user-message><span data-algolia-text="query"></span></swc-user-message>
      </swc-conversation-turn>
      <swc-conversation-turn type="system">
        <swc-system-message>
          <div class="poc-answer" data-algolia-html="answerHtml"></div>
          <swc-message-sources slot="sources" accessible-label="Sources for this answer"
            data-algolia-if="hasSources" data-algolia-each="sources">
            <a data-algolia-attr-href="url" data-algolia-text="title"
              target="_blank" rel="noopener noreferrer"></a>
          </swc-message-sources>
        </swc-system-message>
      </swc-conversation-turn>
    </template>
    <template slot="error-card">
      <div role="alert">
        <p data-algolia-text="fallbackMessage"></p>
        <p data-algolia-text="detail"></p>
        <button type="button" data-algolia-action="retry">Try again</button>
      </div>
    </template>
    <template slot="thinking"></template>
    <template slot="source-pill"></template>
    <template slot="sample-questions"></template>
    <template slot="welcome"></template>
  `;
  const welcome = engine.querySelector('template[slot="welcome"]');
  welcome.content.append(dialog.querySelector('.chat-welcome-region').cloneNode(true));
  const reset = dialog.querySelector('.chat-new');
  reset.removeAttribute('disabled');
  reset.setAttribute('data-algolia-action', 'reset');
  engine.querySelector('[slot="header"]').append(reset);
  const prompt = dialog.querySelector('swc-prompt-field');
  prompt.removeAttribute('disabled');
  prompt.slot = 'composer';
  prompt.setAttribute('data-algolia-prop-generating', 'busy');
  prompt.setAttribute('data-algolia-on-swc-prompt-field-submit', 'ask');
  prompt.setAttribute('data-algolia-on-swc-prompt-field-stop', 'stop');
  prompt.querySelector('[slot="legal"]').textContent = 'Local test only. Answers are mocked. History is not restored after navigation.';
  engine.append(prompt);
  engine.addEventListener('algolia-chat:state-change', ({ detail }) => {
    // beta.6 disables pointer events for Stop when the whole field is disabled.
    prompt.disabled = detail.isInputBlocked && !detail.isStreaming;
  });
  engine.addEventListener('swc-suggestion', ({ detail }) => { prompt.value = detail.label; });
  dialog.querySelector('.chat-body').replaceWith(engine);
}
