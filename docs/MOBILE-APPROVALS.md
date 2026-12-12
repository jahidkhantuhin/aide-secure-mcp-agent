# Mobile approvals

When a private owner requests an approval, Aide creates a five-minute review link. Opening it displays the action after owner sign-in. Tapping **Approve** runs the usual policy and destination checks and opens the normal undo window. Editing or resolving the approval invalidates the earlier link. Keep the link private even though it also requires the owner session.

## Mock delivery

Leave both channel flags off and use the normal owner setup. Create an approval in **Approvals**, then inspect the latest `mockApprovalNotifications` document in the private MongoDB instance. Open its `url` before `expiresAt`. MongoDB removes expired records via its TTL index. If using a phone, the configured `WEB_ORIGIN` must be reachable from the phone.

## Telegram

On the private HTTPS instance, set `AIDE_TELEGRAM_APPROVALS_ENABLED=true`, `AIDE_TELEGRAM_BOT_TOKEN`, and `AIDE_TELEGRAM_CHAT_ID`. Start a private chat with the bot before sending. Aide sends a generic message with an inline link. [Telegram Bot API](https://core.telegram.org/bots/api#sendmessage)

## WhatsApp Cloud API

Set `AIDE_WHATSAPP_APPROVALS_ENABLED=true` and the access token, phone number ID, recipient, Graph API version, approved template name, and template language shown in `.env.example`. Configure the template with a generic body and one dynamic URL button at index 0. Its URL must be `https://your-aide-host/approvals/mobile#{{1}}`, using the same origin as `WEB_ORIGIN`. Aide passes only the signed suffix to Meta. [WhatsApp template request](https://www.postman.com/meta/whatsapp-business-platform/request/lwtlz1k/send-message-template-interactive)

To acknowledge signed delivery callbacks, set both `AIDE_WHATSAPP_WEBHOOK_VERIFY_TOKEN` and `AIDE_WHATSAPP_APP_SECRET`. Register `/api/approval-webhooks/whatsapp` at the app origin. Callbacks never resolve approvals.

## Install and verify

Open **Approvals** in a supported browser and choose **Install** or **Add to Home Screen**. The app opens the owner-only approval board and requires a connection. Restart the API and web app after changing channel settings. Run `pnpm check` for signing, expiry, replay, provider payload and webhook fixtures. Test live delivery separately with an authorized test recipient.
