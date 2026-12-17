import { getConfig, removeForAudience } from '../../scripts/ak.js';
import loadStyles from '../../scripts/utils/stylesheet.js';
import '../../deps/se/se.js';

const instances = new WeakMap();
let toolkit;
let styles;

function parseWelcome(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const content = doc.querySelector('main') || doc.body;
  const sections = [...content.children];
  const headings = [...(sections[0]?.querySelectorAll('h2') || [])];
  const labels = [...(sections[1]?.querySelectorAll('h3') || [])]
    .filter((heading) => !heading.closest('ul, ol'));
  const lists = [...(sections[1]?.querySelectorAll('ul') || [])];
  const greeting = headings[0]?.textContent.trim();
  const label = labels[0]?.textContent.trim();
  const questions = [...(lists[0]?.querySelectorAll(':scope > li') || [])]
    .map((item) => item.textContent.trim());
  if (sections.length !== 2 || headings.length !== 1 || labels.length !== 1
    || lists.length !== 1 || !greeting || !label
    || !questions.length || questions.some((question) => !question)) {
    throw new Error('Chat welcome content must contain an H2 in the first section, with an H3 label and a nonempty question list in the second section.');
  }
  return { greeting, label, questions };
}

async function loadWelcome(region) {
  const retry = region.querySelector('button');
  if (retry?.getAttribute('aria-disabled') === 'true') { return; }
  retry?.setAttribute('aria-disabled', 'true');
  let content;
  try {
    const path = `${getConfig().locale.prefix}/fragments/private/ai-chat.plain.html`;
    const response = await fetch(path);
    if (!response.ok) { throw new Error(`Could not load chat welcome content (${response.status}): ${path}`); }
    const { greeting, label, questions } = parseWelcome(await response.text());
    const message = document.createElement('div');
    message.className = 'chat-welcome';
    const introduction = document.createElement('div');
    introduction.className = 'chat-greeting';
    const mark = document.createElement('span');
    mark.className = 'chat-mark';
    mark.setAttribute('aria-hidden', 'true');
    const welcome = document.createElement('h2');
    welcome.textContent = greeting;
    introduction.append(mark, welcome);
    const heading = document.createElement('h3');
    heading.textContent = label;
    heading.slot = 'heading';
    const suggestions = document.createElement('swc-suggestion-group');
    suggestions.append(heading);
    for (const question of questions) {
      const item = document.createElement('swc-suggestion-item');
      item.textContent = question;
      suggestions.append(item);
    }
    message.append(introduction, suggestions);
    content = message;
  } catch (error) {
    getConfig().log(error);
    const notice = document.createElement('div');
    notice.className = 'chat-content-notice';
    notice.setAttribute('role', 'status');
    const paragraph = document.createElement('p');
    paragraph.textContent = 'Welcome content could not load. You can still close and reopen chat.';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chat-welcome-retry';
    button.textContent = 'Retry welcome content';
    notice.append(paragraph, button);
    content = notice;
  }
  const restoreFocus = retry === document.activeElement;
  region.replaceChildren(content);
  const dialog = region.closest('se-dialog');
  if (restoreFocus && dialog.open) {
    (region.querySelector('button') || dialog.querySelector('.chat-close')).focus();
  }
}

// Attachments are deferred. SWC currently has no public option to hide its upload control.
async function disableAttachments(prompt) {
  await prompt.updateComplete;
  const actions = prompt.shadowRoot.querySelector('.swc-PromptField-leading-actions');
  if (!actions) { throw new Error('The chat attachment override no longer matches the SWC prompt field.'); }
  actions.style.display = 'none';
  for (const type of ['dragover', 'drop']) {
    prompt.addEventListener(type, (event) => {
      const transfer = event.dataTransfer;
      if (!transfer || (!transfer.types.includes('Files') && !transfer.files.length)) { return; }
      event.preventDefault();
      event.stopImmediatePropagation();
      transfer.dropEffect = 'none';
    }, { capture: true });
  }
}

async function populate(el, state) {
  const status = el.querySelector('.chat-status');
  const region = el.querySelector('.chat-welcome-region');
  try {
    const prompt = document.createElement('swc-prompt-field');
    prompt.setAttribute('accessible-label', 'Message Spectrum AI');
    prompt.setAttribute('send-accessible-label', 'Send message');
    // prompt.setAttribute('upload-accessible-label', 'Add attachments');
    prompt.setAttribute('placeholder', 'Ask about Spectrum');
    prompt.setAttribute('variant', 'balanced');
    prompt.setAttribute('disabled', '');
    const legal = document.createElement('span');
    legal.slot = 'legal';
    legal.textContent = 'Messages cannot be sent in this preview.';
    prompt.append(legal);
    state.dialog.append(prompt);
    await disableAttachments(prompt);
    region.addEventListener('swc-suggestion', ({ detail }) => { prompt.value = detail.label; });
    status.textContent = 'Chat is not connected yet. Sending messages will be available after the Algolia integration is configured.';
    await loadWelcome(region);
    if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
      const { default: connectLocal } = await import('./local.js');
      await connectLocal(state.dialog);
    }
    state.dialog.dataset.state = 'ready';
  } catch (error) {
    getConfig().log(error);
    status.setAttribute('role', 'alert');
    status.textContent = 'Chat could not load. Reload the page to try again.';
    const reload = document.createElement('button');
    reload.type = 'button';
    reload.textContent = 'Reload page';
    reload.addEventListener('click', () => window.location.reload());
    region.replaceChildren(reload);
    state.dialog.dataset.state = 'error';
  } finally {
    state.dialog.removeAttribute('aria-busy');
  }
}

async function init(el) {
  if (instances.has(el)) { return instances.get(el).ready; }
  const dialog = document.createElement('se-dialog');
  dialog.id = 'spectrum-chat';
  dialog.setAttribute('manual', '');
  dialog.setAttribute('accessible-label', 'AI Assistant');
  dialog.setAttribute('aria-busy', 'true');
  dialog.innerHTML = `
    <div class="chat-header">
      <swc-action-button class="chat-new" accessible-label="New chat" size="m" quiet disabled>
        <swc-icon-ai-chat-conversation slot="icon" aria-hidden="true"></swc-icon-ai-chat-conversation>
      </swc-action-button>
      <swc-close-button class="chat-close" accessible-label="Close chat" size="m"></swc-close-button>
    </div>
    <div class="chat-body" role="region" aria-label="Conversation" tabindex="0">
      <p class="chat-status" role="status" aria-atomic="true">Loading chat...</p>
      <div class="chat-welcome-region"></div>
    </div>
  `;
  el.append(dialog);
  const state = { dialog, opener: null, ready: null };
  instances.set(el, state);
  dialog.addEventListener('click', (event) => {
    const retry = event.target instanceof Element && event.target.closest('.chat-welcome-retry');
    if (retry) { loadWelcome(retry.closest('.chat-welcome-region')); }
  });
  const close = () => {
    const restoreFocus = dialog.contains(document.activeElement);
    dialog.close();
    dialog.inert = true;
    if (restoreFocus && state.opener?.isConnected) { state.opener.focus(); }
  };
  dialog.querySelector('.chat-close').addEventListener('click', close);
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) { return; }
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) { return; }
    dialog.inert = true;
    state.opener?.setAttribute('aria-expanded', 'false');
  });
  state.ready = populate(el, state);
  return state.ready;
}

function trackViewport(dialog) {
  const viewport = window.visualViewport;
  if (!viewport) { return; }
  const controller = new AbortController();
  const update = () => {
    dialog.style.setProperty('--chat-viewport-height', `${viewport.height}px`);
    dialog.style.setProperty('--chat-viewport-top', `${viewport.offsetTop}px`);
  };
  update();
  viewport.addEventListener('resize', update, { signal: controller.signal });
  viewport.addEventListener('scroll', update, { signal: controller.signal });
  dialog.addEventListener('close', () => controller.abort(), { once: true });
}

export async function openChat(opener) {
  let el = document.querySelector('.chat');
  if (!el) {
    el = document.createElement('div');
    el.className = 'chat';
    document.body.append(el);
  }
  await removeForAudience({ privateEl: el });
  if (!el.isConnected) { return; }
  await (styles ??= loadStyles('/blocks/chat/chat.css'));
  await (toolkit ??= import('../../deps/swc/components/dist/index.js'));
  const ready = init(el);
  const state = instances.get(el);
  state.opener?.setAttribute('aria-expanded', 'false');
  state.opener = opener;
  opener.ariaControlsElements = [state.dialog];
  await state.dialog.updateComplete;
  state.dialog.inert = false;
  if (!state.dialog.open) {
    state.dialog.show();
    trackViewport(state.dialog);
  }
  await state.dialog.updateComplete;
  opener.setAttribute('aria-expanded', 'true');
  const close = state.dialog.querySelector('.chat-close');
  await close.updateComplete;
  close.focus();
  await ready;
}
