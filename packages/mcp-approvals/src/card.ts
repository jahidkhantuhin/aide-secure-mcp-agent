export const resourceUri = 'ui://aide-approvals/preview.html';
export const appMimeType = 'text/html;profile=mcp-app';

export const cardHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Aide approval preview</title>
<style>
  :root { color-scheme: light dark; font: 15px system-ui, sans-serif; }
  body { margin: 0; padding: 12px; }
  main { border: 1px solid GrayText; border-radius: 10px; padding: 16px; }
  h1 { font-size: 1.2rem; margin: 0 0 12px; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; }
</style>
</head>
<body>
<main>
  <h1>Approval preview</h1>
  <pre id="details" role="status">Waiting for Aide…</pre>
  <p>Open Approvals in Aide to make a decision.</p>
</main>
<script>
  const details = document.getElementById('details');
  let initialized = false;
  const send = (message) => window.parent.postMessage({ jsonrpc: '2.0', ...message }, '*');
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.jsonrpc !== '2.0') return;
    const message = event.data;
    if (message.id === 1 && message.result?.protocolVersion === '2026-01-26' && !initialized) {
      initialized = true;
      send({ method: 'ui/notifications/initialized' });
    }
    if (!initialized) return;
    if (message.method === 'ui/notifications/tool-result') {
      const text = message.params?.content?.find((item) => item.type === 'text')?.text;
      if (typeof text === 'string') details.textContent = text;
    }
    if (message.method === 'ui/resource-teardown' && message.id !== undefined) {
      send({ id: message.id, result: {} });
    }
  });
  if (window.parent !== window) {
    send({ id: 1, method: 'ui/initialize', params: {
      appInfo: { name: 'Aide approval preview', version: '0.1.0' },
      appCapabilities: {},
      protocolVersion: '2026-01-26'
    } });
  }
</script>
</body>
</html>`;
