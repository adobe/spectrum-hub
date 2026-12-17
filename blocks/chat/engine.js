import loadScript from '../../scripts/utils/script.js';

export default async function mount(dialog, config) {
  if (!customElements.get('algolia-chat')) {
    const runtimeUrl = new URL('../../deps/algolia-chat/algolia-chat.js', import.meta.url).href;
    await loadScript(runtimeUrl).catch(() => {
      throw new Error('Could not load the self-hosted chat runtime.');
    });
  }
  if (!customElements.get('algolia-chat')) {
    throw new Error('The chat runtime did not register the algolia-chat element.');
  }
  const engine = document.createElement('algolia-chat');
  engine.className = 'chat-body';
  engine.style.overflow = 'hidden';
  engine.setAttribute('role', 'region');
  engine.setAttribute('aria-label', 'Conversation');
  engine.setAttribute('app-id', config.appId);
  engine.setAttribute('api-key', config.apiKey);
  engine.setAttribute('index-name', config.indexName);
  engine.setAttribute('default-open-mode', 'inline');
  engine.setAttribute('show-welcome', 'false');
  engine.setAttribute('brand-name', 'Adobe Spectrum');
  engine.setAttribute('record-fields', '{"url":["url","objectID"]}');
  engine.innerHTML = `
    <style slot="theme">
      :host :has(> slot[name="composer"]) {
        padding-inline: 0;
      }
    </style>
    <algolia-agent role="primary" label="Spectrum Assistant"></algolia-agent>
    <template slot="thread">
      <div class="chat-thread">
        <swc-conversation-thread data-algolia-items></swc-conversation-thread>
      </div>
    </template>
    <template slot="message">
      <swc-conversation-turn type="user">
        <swc-user-message><span data-algolia-text="query"></span></swc-user-message>
      </swc-conversation-turn>
      <swc-conversation-turn type="system">
        <swc-system-message>
          <div data-algolia-unless="hasError">
            <swc-response-status aria-live="polite" accessible-label="Response steps"
              data-algolia-attr-status="turnStatus"
              data-algolia-map-status="loading:active,streaming:active,success:complete,stopped:stopped,error:stopped"
              data-algolia-prop-open="streaming" data-algolia-each="steps">
              <swc-response-status-step data-algolia-attr-status="status"
                data-algolia-map-status="loading:active,streaming:active,success:complete,stopped:stopped,error:stopped">
                <span slot="label" data-algolia-text="label"></span>
              </swc-response-status-step>
            </swc-response-status>
          </div>
          <div class="chat-answer" data-algolia-html="answerHtml"></div>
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
  `;
  engine.querySelector('algolia-agent').setAttribute('agent-id', config.agentId);
  const thread = engine.querySelector('template[slot="thread"]').content.querySelector('.chat-thread');
  thread.prepend(dialog.querySelector('.chat-welcome-region').cloneNode(true));
  const reset = dialog.querySelector('.chat-new');
  reset.removeAttribute('disabled');
  reset.setAttribute('data-algolia-action', 'reset');
  const header = dialog.querySelector('.chat-header');
  const restoreHeaderFocus = header.contains(document.activeElement);
  header.slot = 'header';
  engine.append(header);
  const prompt = dialog.querySelector('swc-prompt-field');
  prompt.removeAttribute('disabled');
  prompt.slot = 'composer';
  prompt.setAttribute('data-algolia-prop-generating', 'busy');
  prompt.setAttribute('data-algolia-on-swc-prompt-field-submit', 'ask');
  prompt.setAttribute('data-algolia-on-swc-prompt-field-stop', 'stop');
  prompt.querySelector('[slot="legal"]').textContent = 'Live Algolia preview. Messages are sent to Algolia. History is not restored after navigation.';
  engine.append(prompt);
  engine.addEventListener('algolia-chat:state-change', ({ detail }) => {
    // beta.6 disables pointer events for Stop when the whole field is disabled.
    prompt.disabled = detail.isInputBlocked && !detail.isStreaming;
    engine.toggleAttribute('data-has-conversation', detail.turns.length > 0);
  });
  engine.addEventListener('algolia-chat:state-change', () => {
    requestAnimationFrame(() => {
      if (restoreHeaderFocus && dialog.open && document.activeElement === document.body) {
        header.querySelector('.chat-close').focus();
      }
    });
  }, { once: true });
  engine.addEventListener('swc-suggestion', ({ detail }) => { prompt.value = detail.label; });
  dialog.querySelector('.chat-body').replaceWith(engine);
}
