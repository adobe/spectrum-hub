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
  for (const field of ['appId', 'apiKey', 'indexName', 'agentId', 'runtimeUrl']) {
    if (typeof config?.[field] !== 'string' || !config[field].trim()) {
      throw new Error(`Local chat configuration requires a nonempty ${field}.`);
    }
    config[field] = config[field].trim();
  }
  let runtime;
  try {
    runtime = new URL(config.runtimeUrl);
  } catch {
    throw new Error('Local chat runtimeUrl must be an absolute loopback URL.');
  }
  if (!['http:', 'https:'].includes(runtime.protocol)
    || !['localhost', '127.0.0.1', '[::1]'].includes(runtime.hostname)
    || runtime.username || runtime.password || runtime.search || runtime.hash) {
    throw new Error('Local chat runtimeUrl must use HTTP or HTTPS on a loopback host, without credentials, query, or fragment.');
  }
  const { default: mount } = await import('./engine.js');
  await mount(dialog, config);
}
