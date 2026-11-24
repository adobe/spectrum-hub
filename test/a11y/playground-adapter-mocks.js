const reactSource = `
  export const Fragment = Symbol('Fragment');
  export function createElement(type, props, ...children) {
    return { type, props: { ...props, ...(children.length
      ? { children: children.length === 1 ? children[0] : children } : {}) } };
  }
`;

const reactDomSource = `
  function node(value) {
    if (value == null || typeof value === 'boolean') return document.createTextNode('');
    if (Array.isArray(value)) {
      const fragment = document.createDocumentFragment();
      value.forEach(child => fragment.append(node(child)));
      return fragment;
    }
    if (typeof value !== 'object') return document.createTextNode(String(value));
    const { type, props } = value;
    if (typeof type === 'function') return node(type(props));
    if (typeof type === 'symbol') return node(props.children);
    const element = document.createElement(type);
    Object.entries(props).forEach(([name, entry]) => {
      if (name === 'children' || name === 'key' || entry == null) return;
      if (name === 'onPress') { element.addEventListener('click', entry); return; }
      if (name === 'style') { Object.assign(element.style, entry); return; }
      if (name === 'disabled') { element.disabled = entry; return; }
      element.setAttribute(name === 'className' ? 'class' : name, String(entry));
    });
    element.append(node(props.children));
    return element;
  }
  export function createRoot(mount, callbacks) {
    return {
      render(tree) {
        try { mount.replaceChildren(node(tree)); }
        catch (error) { callbacks.onUncaughtError(error); }
      },
      unmount() { mount.replaceChildren(); }
    };
  }
`;

const swcSource = `
  export class Button extends HTMLElement {
    connectedCallback() { this.setAttribute('role', 'button'); this.tabIndex = 0; }
  }
  export class ConversationTurn extends HTMLElement {}
  export class UserMessage extends HTMLElement {}
  export class SystemMessage extends HTMLElement {}
  export class ResponseStatus extends HTMLElement {}
  export class ResponseStatusStep extends HTMLElement {}
`;

function componentSource(url) {
  const names = url.searchParams.get('exports').split(',');
  const ai = url.pathname.includes('/ai@');
  const header = `
    import { createElement as h } from 'https://esm.sh/react@19.3.1';
    ${ai ? "import { IconContext as context } from '@react-spectrum/s2/Icon';" : 'const context = {};'}
  `;
  return header + names.map((name) => {
    if (name === 'IconContext') { return 'export { context as IconContext };'; }
    if (name === 'Provider') {
      return `export function Provider(props) {
        window.activeIconContext = context;
        return h('div', { 'data-scheme': props.colorScheme }, props.children);
      }`;
    }
    if (name === 'Button') {
      return `export function Button(props) { return h('button', {
        disabled: props.isDisabled, 'data-size': props.size
      }, props.children); }`;
    }
    return `export function ${name}(props) {
      ${ai ? "if (window.activeIconContext !== context) throw new Error('Duplicate S2 context');" : ''}
      return h('span', { 'data-component': '${name}', 'data-state': props.status }, props.children);
    }`;
  }).join('\n');
}

export async function mockAdapterPackages(page) {
  await page.route('https://use.typekit.net/**', (route) => route.fulfill({
    contentType: 'text/css', body: '',
  }));
  await page.route('https://unpkg.com/**', (route) => route.fulfill({
    contentType: 'text/css', body: '', headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  await page.route('https://esm.sh/**', (route) => {
    const url = new URL(route.request().url());
    let body;
    if (url.pathname.endsWith('.css')) {
      return route.fulfill({
        contentType: 'text/css', body: '', headers: { 'Access-Control-Allow-Origin': '*' },
      });
    }
    if (/^\/react@/.test(url.pathname)) {
      body = reactSource;
    } else if (/^\/react-dom@/.test(url.pathname)) {
      body = reactDomSource;
    } else if (url.pathname.includes('/@adobe/spectrum-wc@')) {
      body = swcSource;
    } else if (url.searchParams.has('exports')) {
      body = componentSource(url);
    } else {
      throw new Error(`Unexpected adapter package request: ${url.href}`);
    }
    return route.fulfill({
      contentType: 'application/javascript', body, headers: { 'Access-Control-Allow-Origin': '*' },
    });
  });
}
