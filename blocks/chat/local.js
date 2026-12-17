export default async function connectLocal(dialog) {
  const response = await fetch('/blocks/chat/chat.local.json', { cache: 'no-store' });
  if (response.status === 404) { return; }
  if (!response.ok) {
    throw new Error(`Could not load local chat configuration (${response.status}).`);
  }
  let config;
  try {
    config = await response.json();
  } catch {
    throw new Error('Local chat configuration must be valid JSON.');
  }
  for (const field of ['appId', 'apiKey', 'indexName', 'agentId']) {
    if (typeof config?.[field] !== 'string' || !config[field].trim()) {
      throw new Error(`Local chat configuration requires a nonempty ${field}.`);
    }
    config[field] = config[field].trim();
  }
  const { default: mount } = await import('./engine.js');
  await mount(dialog, config);
}
