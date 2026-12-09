import { getConfig, removeForAudience } from '../../scripts/ak.js';
import '../../deps/se/se.js';

const instances = new WeakMap();
let toolkit;
let styles;

function loadStyles(path) {
  const { href } = new URL(path, getConfig().codeBase);
  const existing = [...document.querySelectorAll('link[rel="stylesheet"]')]
    .find((link) => link.href === href);
  if (existing?.sheet) { return Promise.resolve(); }
  return new Promise((resolve, reject) => {
    const link = existing || document.createElement('link');
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', () => reject(new Error(`Could not load chat styles: ${path}`)), { once: true });
    if (!existing) {
      link.rel = 'stylesheet';
      link.href = href;
      document.head.append(link);
    }
  });
}

function parseWelcome(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const content = doc.querySelector('main') || doc.body;
  const sections = [...content.children];
  const headings = [...(sections[0]?.querySelectorAll('h1') || [])];
  const lists = [...(sections[1]?.querySelectorAll('ul') || [])];
  const greeting = headings[0]?.textContent.trim();
  const questions = [...(lists[0]?.querySelectorAll(':scope > li') || [])]
    .map((item) => item.textContent.trim());
  if (sections.length !== 2 || headings.length !== 1 || lists.length !== 1 || !greeting
    || !questions.length || questions.some((question) => !question)) {
    throw new Error('Chat welcome content must contain an H1 in the first section and a nonempty question list in the second section.');
  }
  return { greeting, questions };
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
    const { greeting, questions } = parseWelcome(await response.text());
    const turn = document.createElement('swc-conversation-turn');
    turn.type = 'system';
    const message = document.createElement('swc-system-message');
    message.className = 'chat-welcome';
    const welcome = document.createElement('h1');
    welcome.textContent = greeting;
    const heading = document.createElement('h2');
    heading.textContent = 'Example questions';
    heading.slot = 'heading';
    const suggestions = document.createElement('swc-suggestion-group');
    suggestions.append(heading);
    for (const question of questions) {
      const item = document.createElement('swc-suggestion-item');
      item.textContent = question;
      suggestions.append(item);
    }
    suggestions.slot = 'suggestions';
    message.append(welcome, suggestions);
    turn.append(message);
    content = turn;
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
  const template = dialog.querySelector('template[slot="welcome"]');
  if (template) { template.content.replaceChildren(region.cloneNode(true)); }
  if (restoreFocus && dialog.open) {
    (region.querySelector('button') || dialog.querySelector('.chat-close')).focus();
  }
}

async function populate(el, state) {
  const status = el.querySelector('.chat-status');
  const region = el.querySelector('.chat-welcome-region');
  try {
    await (toolkit ??= import('../../deps/components/dist/patterns/ai-toolkit/index.js'));
    const prompt = document.createElement('swc-prompt-field');
    prompt.setAttribute('accessible-label', 'Message Spectrum AI');
    prompt.setAttribute('send-accessible-label', 'Send message');
    prompt.setAttribute('upload-accessible-label', 'Add attachments');
    prompt.setAttribute('placeholder', 'Ask about Spectrum');
    prompt.setAttribute('variant', 'subtle');
    prompt.setAttribute('disabled', '');
    const legal = document.createElement('span');
    legal.slot = 'legal';
    legal.textContent = 'Messages cannot be sent in this preview.';
    prompt.append(legal);
    state.dialog.append(prompt);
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
  // TODO: get swc's close button vendored to use as the close button
  dialog.innerHTML = `
    <div class="chat-header">
      <div class="chat-heading">
        <h2 class="chat-title">AI Assistant</h2>
        <span class="chat-beta">Beta</span>
      </div>
      <div class="chat-actions">
        <button class="chat-new" type="button" disabled>New chat</button>
        <button class="chat-close" type="button" aria-label="Close chat" autofocus>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="1.5"/>
          </svg>
        </button>
      </div>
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
  const ready = init(el);
  const state = instances.get(el);
  state.opener?.setAttribute('aria-expanded', 'false');
  state.opener = opener;
  opener.setAttribute('aria-controls', state.dialog.id);
  await state.dialog.updateComplete;
  state.dialog.inert = false;
  if (!state.dialog.open) { state.dialog.show(); }
  await state.dialog.updateComplete;
  opener.setAttribute('aria-expanded', 'true');
  state.dialog.querySelector('.chat-close').focus();
  await ready;
}
