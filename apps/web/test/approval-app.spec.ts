import { expect, test } from '@playwright/test';
import { cardHtml } from '../../../packages/mcp-approvals/src/card.js';

test('renders the approval card through the MCP Apps iframe handshake', async ({
  page,
}) => {
  const preview = 'Status: pending\nSubject: <img src=x onerror=alert(1)>';
  await page.setContent(
    '<iframe id="approval" sandbox="allow-scripts"></iframe>',
  );
  await page.evaluate(
    ({ markup, previewText }) => {
      const frame = document.querySelector<HTMLIFrameElement>('#approval')!;
      const reply = (message: object) =>
        frame.contentWindow?.postMessage({ jsonrpc: '2.0', ...message }, '*');
      window.addEventListener('message', (event) => {
        if (
          event.source !== frame.contentWindow ||
          event.data?.jsonrpc !== '2.0'
        )
          return;
        if (event.data.method === 'ui/initialize') {
          reply({
            id: event.data.id,
            result: { protocolVersion: '2026-01-26' },
          });
        }
        if (event.data.method === 'ui/notifications/initialized') {
          reply({
            method: 'ui/notifications/tool-result',
            params: { content: [{ type: 'text', text: previewText }] },
          });
        }
      });
      frame.srcdoc = markup;
    },
    { markup: cardHtml, previewText: preview },
  );
  const card = page.frameLocator('#approval');
  await expect(
    card.getByRole('heading', { name: 'Approval preview' }),
  ).toBeVisible();
  await expect(card.getByRole('status')).toHaveText(preview);
  await expect(card.locator('img')).toHaveCount(0);
});
