import {
  getScheme, getConfig, setScheme, removeForAudience,
} from '../../scripts/ak.js';
import { SEARCH_ANNOUNCE_EVENT } from '../../scripts/utils/nav-events.js';
import { setColorScheme as setSectionScheme } from '../section-metadata/section-metadata.js';

const { log } = getConfig();
const LAZY_TIMEOUT = 3000;

const loadSearch = () => import('../search/search.js');
const chatLoading = new WeakSet();

function handleColorScheme() {
  const scheme = getScheme() === 'dark-scheme' ? 'light-scheme' : 'dark-scheme';
  setScheme(document.body, scheme);
  // Re-calculate section schemes
  const sections = document.querySelectorAll('.section');
  for (const section of sections) {
    setSectionScheme(section);
  }
}

const handleSearch = async (e) => {
  await loadSearch();
  const status = document.createElement('div');
  status.className = 'visually-hidden';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');

  const shSearch = document.createElement('sh-search');
  const btn = e.target.closest('.action-button');
  btn.before(status, shSearch);

  let announcementTimeout;
  shSearch.addEventListener(SEARCH_ANNOUNCE_EVENT, ({ detail }) => {
    status.textContent = '';
    clearTimeout(announcementTimeout);
    announcementTimeout = setTimeout(() => {
      status.textContent = detail.message;
    }, 0);
  });

  shSearch.addEventListener('clear', () => {
    clearTimeout(announcementTimeout);
    status.remove();
    shSearch.remove();
    btn.focus();
  });
};

async function handleAi(event) {
  const button = event.currentTarget;
  if (chatLoading.has(button)) { return; }
  chatLoading.add(button);
  button.setAttribute('aria-busy', 'true');
  try {
    const { openChat } = await import('../chat/chat.js');
    chatLoading.delete(button);
    await openChat(button);
  } catch (error) {
    log(error);
    const notice = document.createElement('span');
    notice.className = 'chat-launch-error';
    notice.setAttribute('role', 'alert');
    notice.textContent = 'Chat could not load. Reload the page to try again.';
    button.parentElement.querySelector('.chat-launch-error')?.remove();
    button.after(notice);
  } finally {
    button.removeAttribute('aria-busy');
    chatLoading.delete(button);
  }
}

function handleSettings() {
  log('You clicked settings');
}

const BUTTONS = {
  scheme: {
    click: handleColorScheme,
  },
  chat: {
    click: handleAi,
  },
  settings: {
    click: handleSettings,
  },
  search: {
    click: handleSearch,
    lazy: loadSearch,
  },
  action: {},
};

export default async function actionButton(a) {
  if (a.dataset.style) { a.classList.add(`action-button-${a.dataset.style}`); }

  // Wrap the text in a span
  const span = document.createElement('span');
  span.textContent = a.lastChild.textContent;
  if (a.dataset.label === 'hide') { span.classList.add('visually-hidden'); }
  a.lastChild.replaceWith(span);

  // The widget name (last path segment) is stamped as data-widget.
  const widget = a.pathname.split('/').filter(Boolean).pop();

  // Hash-based widgets (#action, #scheme, ...) key off the hash; path-based
  // widgets (e.g. search) carry no hash and key off the widget name.
  const buttonProps = BUTTONS[a.hash.replace('#', '')] ?? BUTTONS[widget];
  if (buttonProps?.click === handleAi) {
    await removeForAudience({ privateEl: a });
    if (!a.isConnected) { return; }
  }
  if (buttonProps) {
    const button = document.createElement('button');
    button.className = a.className;
    button.dataset.widget = widget;
    if (buttonProps.click === handleAi) {
      button.type = 'button';
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-expanded', 'false');
    }
    if (buttonProps.click) {
      button.addEventListener('click', buttonProps.click);
    }
    if (buttonProps.lazy) {
      setTimeout(buttonProps.lazy, LAZY_TIMEOUT);
    }
    button.append(...a.childNodes);
    a.replaceWith(button);
  }
}
