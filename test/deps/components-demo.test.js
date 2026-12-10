import { expect } from '@esm-bundle/chai';
import { sendKeys } from '@web/test-runner-commands';

describe('vendored component showcase', function demoTests() {
  this.timeout(8000);
  let frame;
  let doc;
  let errors;

  async function waitFor(check) {
    const deadline = Date.now() + 3000;
    while (!check()) {
      if (Date.now() > deadline) {
        throw new Error('Timed out waiting for the demo state');
      }
      await new Promise((resolve) => { setTimeout(resolve, 20); });
    }
  }

  beforeEach(async () => {
    errors = [];
    frame = document.createElement('iframe');
    frame.src = '/deps/swc/components/deps-components.html';
    await new Promise((resolve) => {
      frame.onload = resolve;
      document.body.append(frame);
    });
    doc = frame.contentDocument;
    frame.contentWindow.addEventListener('error', (event) => errors.push(event.message));
    frame.contentWindow.addEventListener('unhandledrejection', (event) => {
      errors.push(String(event.reason));
    });
    await waitFor(() => doc.body.dataset.ready === 'true');
  });

  afterEach(() => {
    frame.remove();
    expect(errors).to.deep.equal([]);
  });

  async function submit(value) {
    const prompt = doc.querySelector('#chat-prompt');
    const input = prompt.shadowRoot.querySelector('textarea');
    input.value = value;
    input.dispatchEvent(new frame.contentWindow.Event('input', { bubbles: true }));
    await prompt.updateComplete;
    input.dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    }));
    return prompt;
  }

  it('loads the SWC bundle and upstream theme styles', () => {
    for (const tag of [
      'swc-prompt-field', 'swc-tabs', 'swc-tooltip', 'swc-badge', 'swc-close-button',
    ]) {
      expect(frame.contentWindow.customElements.get(tag), tag).to.be.a('function');
    }
    expect(frame.contentWindow.getComputedStyle(doc.documentElement)
      .getPropertyValue('--swc-component-height-100').trim()).not.to.equal('');
    expect(doc.querySelectorAll('swc-conversation-turn')).to.have.length(1);
  });

  it('shows the tooltip example on keyboard focus and dismisses it with Escape', async () => {
    const example = doc.querySelector('#tooltip-example');
    expect(example).not.to.equal(null);
    await waitFor(() => frame.contentWindow.customElements.get('se-button'));
    const host = example.querySelector('se-button');
    await host.updateComplete;
    const trigger = host.shadowRoot.querySelector('button');
    const tooltip = example.querySelector('swc-tooltip');
    await tooltip.updateComplete;
    trigger.focus();
    await sendKeys({ down: 'Shift' });
    await sendKeys({ press: 'Tab' });
    await sendKeys({ up: 'Shift' });
    await sendKeys({ press: 'Tab' });
    await waitFor(() => tooltip.open);
    await tooltip.updateComplete;
    expect(trigger.ariaDescribedByElements).to.include(tooltip);
    await sendKeys({ press: 'Escape' });
    await waitFor(() => !tooltip.open);
    expect(doc.activeElement).to.equal(host);
    expect(host.shadowRoot.activeElement).to.equal(trigger);
  });

  it('renders badge variants and labeled close-button states in the examples', async () => {
    const badges = [...doc.querySelectorAll('#badge-example swc-badge')];
    expect(badges.map((badge) => badge.textContent.trim()))
      .to.deep.equal(['Neutral', 'Complete', 'Needs attention']);
    for (const badge of badges) {
      await badge.updateComplete;
      expect(badge.shadowRoot.querySelector('slot')).not.to.equal(null);
    }

    const buttons = [...doc.querySelectorAll('#close-button-example swc-close-button')];
    expect(buttons).to.have.length(2);
    for (const close of buttons) {
      await close.updateComplete;
      const button = close.shadowRoot.querySelector('button');
      expect(button.getAttribute('aria-label')).to.equal('Close example');
      expect(button.disabled).to.equal(close.hasAttribute('disabled'));
    }
    expect(buttons[0].disabled).to.equal(false);
    expect(buttons[1].disabled).to.equal(true);
  });

  it('submits plain text, completes a simulated response, and records local feedback', async () => {
    const text = '<img src=x onerror=alert(1)>';
    const prompt = await submit(text);
    expect(prompt.generating).to.equal(true);
    expect(doc.querySelector('swc-user-message').textContent).to.equal(text);
    expect(doc.querySelector('swc-user-message img')).to.equal(null);
    await waitFor(() => !prompt.generating);
    const reply = doc.querySelector('swc-conversation-turn:last-child swc-system-message');
    expect(reply.querySelector('swc-response-status').status).to.equal('complete');
    expect(reply.querySelector('swc-message-sources a')).not.to.equal(null);
    const feedback = reply.querySelector('swc-message-feedback');
    await feedback.updateComplete;
    feedback.shadowRoot.querySelector('button').click();
    await feedback.updateComplete;
    expect(feedback.status).to.equal('positive');
    expect(doc.querySelector('#chat-announcement').textContent).to.contain('locally');
  });

  it('runs a suggestion through the chat and stops generation', async () => {
    const suggestion = doc.querySelector('swc-suggestion-item');
    await suggestion.updateComplete;
    const button = suggestion.shadowRoot.querySelector('swc-button');
    await button.updateComplete;
    button.shadowRoot.querySelector('button').click();
    const prompt = doc.querySelector('#chat-prompt');
    expect(prompt.generating).to.equal(true);
    await prompt.updateComplete;
    const input = prompt.shadowRoot.querySelector('textarea');
    const stop = prompt.shadowRoot.querySelector('[accessible-label="Stop generating"]');
    expect(stop).not.to.equal(null);
    await stop.updateComplete;
    stop.shadowRoot.querySelector('button').click();
    expect(prompt.generating).to.equal(false);
    expect(input).not.to.equal(null);
    expect(doc.querySelector('swc-conversation-turn:last-child swc-response-status').status)
      .to.equal('stopped');
  });

  it('ignores blank prompts and cancels pending replies when resetting', async () => {
    await submit('   ');
    expect(doc.querySelectorAll('swc-conversation-turn')).to.have.length(1);
    const prompt = await submit('Reset this conversation');
    expect(prompt.generating).to.equal(true);
    doc.querySelector('#reset-chat').click();
    expect(prompt.generating).to.equal(false);
    expect(doc.querySelectorAll('swc-conversation-turn')).to.have.length(1);
    await new Promise((resolve) => { setTimeout(resolve, 1100); });
    expect(doc.querySelectorAll('swc-conversation-turn')).to.have.length(1);
  });

  it('previews attachment names, allows removal, and carries attachments into the user turn', async () => {
    const picker = doc.querySelector('#chat-file');
    const transfer = new frame.contentWindow.DataTransfer();
    const file = new frame.contentWindow.File(['local content'], 'Brief.txt');
    transfer.items.add(file);
    picker.files = transfer.files;
    picker.dispatchEvent(new frame.contentWindow.Event('change'));
    const prompt = doc.querySelector('#chat-prompt');
    const attachment = prompt.querySelector('swc-upload-attachment');
    expect(attachment.querySelector('[slot="title"]').textContent).to.equal('Brief.txt');
    await attachment.updateComplete;
    const dismiss = attachment.shadowRoot.querySelector('swc-action-button');
    await dismiss.updateComplete;
    dismiss.shadowRoot.querySelector('button').click();
    expect(prompt.querySelector('swc-upload-attachment')).to.equal(null);
    prompt.dispatchEvent(new frame.contentWindow.CustomEvent('swc-prompt-field-drop', {
      detail: { files: [file] },
    }));
    expect(prompt.querySelectorAll('swc-upload-attachment')).to.have.length(1);
    await submit('Describe this attachment');
    expect(prompt.querySelector('swc-upload-attachment')).to.equal(null);
    const card = [...doc.querySelectorAll('swc-user-message')].find((message) => message.type === 'card');
    expect(card).not.to.equal(undefined);
    await card.updateComplete;
    expect(card.querySelector('[slot="title"]').textContent).to.equal('Brief.txt');
  });
});
