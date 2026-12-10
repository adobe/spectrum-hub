import './dist/index.js';

const thread = document.querySelector('#chat-thread');
const prompt = document.querySelector('#chat-prompt');
const picker = document.querySelector('#chat-file');
const announcement = document.querySelector('#chat-announcement');
let pending;

function resetChat() {
  clearTimeout(pending?.timer);
  pending = undefined;
  prompt.generating = false;
  prompt.value = '';
  prompt.querySelectorAll('[slot="attachment"]').forEach((attachment) => attachment.remove());
  thread.replaceChildren(document.querySelector('#welcome-turn').content.cloneNode(true));
  announcement.textContent = 'New demo conversation. Nothing is sent to a server.';
}

function settleResponse(status, text) {
  clearTimeout(pending.timer);
  pending.status.status = status;
  pending.status.querySelector('[slot="label"]').textContent = status === 'complete'
    ? 'Demo response complete' : 'Generation stopped';
  pending.status.querySelector('swc-response-status-step').status = status;
  pending.body.textContent = text;
  if (status === 'complete') {
    pending.turn.querySelectorAll('[hidden]').forEach((element) => { element.hidden = false; });
  }
  pending = undefined;
  prompt.generating = false;
  announcement.textContent = status === 'complete'
    ? 'Demo response ready. Feedback stays local.' : 'Demo response stopped.';
}

function sendMessage(value) {
  const text = value.trim();
  if (!text || pending) {
    return;
  }

  const turn = document.createElement('swc-conversation-turn');
  turn.type = 'user';
  const message = document.createElement('swc-user-message');
  message.textContent = text;
  turn.append(message);
  for (const attachment of prompt.querySelectorAll('[slot="attachment"]')) {
    const file = document.createElement('swc-user-message');
    file.type = 'card';
    const title = document.createElement('span');
    title.slot = 'title';
    title.textContent = attachment.querySelector('[slot="title"]').textContent;
    file.append(title);
    turn.append(file);
    attachment.remove();
  }
  thread.append(turn);

  const reply = document.querySelector('#reply-turn').content.cloneNode(true);
  pending = {
    turn: reply.querySelector('swc-conversation-turn'),
    status: reply.querySelector('swc-response-status'),
    body: reply.querySelector('.components-demo-reply'),
  };
  thread.append(reply);
  prompt.value = '';
  prompt.generating = true;
  announcement.textContent = 'Preparing a simulated response. You can stop generation.';
  pending.timer = setTimeout(() => {
    const response = /bundl|component/i.test(text)
      ? 'All vendored SWC components, including AI Toolkit, tabs, tooltip, badge, and close button, share one bundle so each element registers once. This reply is scripted locally.'
      : 'This demo combines a conversation thread, user and system messages, prompt entry, suggestions, response status, sources, feedback, and attachment previews. Try another prompt, expand the sources, or rate this reply. No AI service is connected.';
    settleResponse('complete', response);
  }, 900);
}

function previewFiles(files) {
  for (const file of files) {
    const attachment = document.createElement('swc-upload-attachment');
    attachment.slot = 'attachment';
    attachment.type = 'card';
    attachment.dismissible = true;
    const title = document.createElement('span');
    title.slot = 'title';
    title.textContent = file.name;
    const subtitle = document.createElement('span');
    subtitle.slot = 'subtitle';
    subtitle.textContent = 'Local preview only';
    attachment.append(title, subtitle);
    prompt.append(attachment);
  }
  announcement.textContent = 'Attachment names previewed locally. File contents are not read or uploaded.';
}

prompt.addEventListener('swc-prompt-field-submit', (event) => sendMessage(event.detail.value));
prompt.addEventListener('swc-prompt-field-stop', () => {
  if (pending) {
    settleResponse('stopped', 'Stopped. This simulated response was cancelled.');
  }
});
prompt.addEventListener('swc-prompt-field-upload-click', () => picker.click());
prompt.addEventListener('swc-prompt-field-drop', (event) => previewFiles(event.detail.files));
picker.addEventListener('change', () => {
  previewFiles(picker.files);
  picker.value = '';
});
prompt.addEventListener('swc-upload-attachment-dismiss', (event) => {
  event.detail.attachment.remove();
  announcement.textContent = 'Local attachment preview removed.';
});
thread.addEventListener('swc-suggestion', (event) => sendMessage(event.detail.label));
thread.addEventListener('swc-message-feedback-change', (event) => {
  event.target.status = event.detail.status;
  announcement.textContent = event.detail.status
    ? 'Feedback saved locally for this demo only.' : 'Local feedback cleared.';
});
document.querySelector('#reset-chat').addEventListener('click', async () => {
  resetChat();
  await prompt.updateComplete;
  prompt.shadowRoot.querySelector('textarea').focus();
});

resetChat();
document.querySelector('#load-status').textContent = 'Components loaded. This demo makes no AI or upload requests.';
document.body.dataset.ready = 'true';

document.body.classList.add('se-loaded');
