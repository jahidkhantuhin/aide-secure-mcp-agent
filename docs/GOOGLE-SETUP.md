# Google Calendar read-only setup

The owner integration reads timed events from the primary Calendar. Live writes and Google-backed MCP reads have separate opt-ins.

1. Create a Google Cloud project and enable the Google Calendar API.
2. In **Google Auth Platform**, configure **Branding**, set **Audience** to **External** and **Testing**, and add your Google account under **Test users**.
3. In **Data Access**, add `https://www.googleapis.com/auth/calendar.events.readonly`.
4. Under **Clients**, create a **Web application** OAuth client. Add **Authorized redirect URI** `http://localhost:3000/api/google/calendar/callback`. Use the exact origin from `WEB_ORIGIN`. For a deployed owner instance, register the corresponding HTTPS URL and the same path.
5. In the ignored root `.env`, set `AIDE_GOOGLE_CALENDAR_ENABLED=true` and `SANDBOX_PUBLIC=false`. Keep your existing owner session secret. Set `AIDE_GOOGLE_OAUTH_CLIENT_ID` and `AIDE_GOOGLE_OAUTH_CLIENT_SECRET` from your client. Generate a dedicated `AIDE_GOOGLE_TOKEN_KEY` with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
6. Restart Aide. Sign in to the owner workspace and select **Connect or reconnect Google Calendar**. After consent, use the same signed-in browser to open `/api/google/calendar/events?start=2026-12-12T00:00:00Z&end=2026-12-13T00:00:00Z` on your configured web origin. Substitute a range containing a timed event.

External Testing supports up to 100 listed test users. Google shows a consent warning and expires Calendar authorizations and refresh tokens after seven days. To re-consent, use **Connect or reconnect Google Calendar** again. For redirect errors, compare the complete registered URI against `WEB_ORIGIN` and the callback path. For an access denial, check the test-user list and your account administrator's OAuth policy.

Google documentation checked December 12, 2026. [Google Auth Platform](https://support.google.com/cloud/answer/15544987) · [Testing limits](https://support.google.com/cloud/answer/15549945) · [OAuth for web servers](https://developers.google.com/identity/protocols/oauth2/web-server) · [Calendar events list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)

## Calendar diagnostics

Run `pnpm google:check` to print the redirect URI and requested scope and check whether the stored owner grant can refresh. This does not query Calendar events. Run `pnpm google:smoke` to refresh and list the timed-event count for the next seven days. Both commands leave Calendar records unchanged and print no event titles, identities, or credentials. Use the printed redirect URI to compare with the Google Cloud client registration.

## Provider status

To enable live actions on the Approvals page, set `AIDE_GOOGLE_WRITES_ENABLED=true` alongside the provider flags and restart the API, worker, and web app. For real Calendar moves, add `https://www.googleapis.com/auth/calendar.events.owned` in Google Auth Platform and reconnect Calendar. In **Approvals**, select **Move a real Google Calendar event**, choose the event’s current date, then select the timed event from your primary calendar. Edit the proposed start and end times and review the preview before approving.

Approve the preview and wait for the undo window to pass. The worker uses the reviewed ETag for Calendar moves and checks mail egress before a Gmail send. If a result is uncertain, review Calendar or Gmail directly before requesting the action again. Aide does not retry the remote write automatically.

## Test live actions in Approvals

Confirm **Google Calendar** and **Gmail** show **Connected** in **Workspace**. Enable live writes as described above, then open **Approvals → Request approval**.

### Send a real Gmail message to yourself

| Field       | Example                                                  |
| ----------- | -------------------------------------------------------- |
| **Action**  | Send real Gmail                                          |
| **To**      | Your own Gmail address                                   |
| **Subject** | Aide live approval test                                  |
| **Body**    | This is a test message sent after I approved it in Aide. |

1. Click **Request approval** and check the recipient, subject, and body in the preview. The card should identify it as a live Google action.
2. Click **Approve** and wait for the undo window to end.
3. Confirm the card shows **Executed** and the message appears in Gmail’s **Sent** folder.

### Move a real Google Calendar event

Use a timed event on your primary calendar. For example, create **Aide Calendar Test** in Google Calendar from **3:00 PM to 3:30 PM**, with no guests. If you already created it, use its current date and times.

| Field                               | Example                                       |
| ----------------------------------- | --------------------------------------------- |
| **Action**                          | Move a real Google Calendar event             |
| **Current event date (local time)** | The date the event is currently scheduled for |
| **Event**                           | Aide Calendar Test                            |
| **New start (local time)**          | Same date, 4:00 PM                            |
| **New end (local time)**            | Same date, 4:30 PM                            |

1. Choose the current date, then select the event by title and start time. Aide fills in its current times. Changing **New start** shifts **New end** to preserve the event’s duration.
2. Click **Request approval** and confirm the preview shows **3:00–3:30 PM → 4:00–4:30 PM** in your local time.
3. Click **Approve** and wait for the undo window to end. Confirm the card shows **Executed**, then refresh Google Calendar and check the new time.

The Gmail CLI smoke test below is separate from testing the Approvals page.

Gmail read access uses the restricted `gmail.readonly` scope. Draft management uses the restricted `gmail.compose` scope, which also grants send access at Google. Direct sends can use the narrower, sensitive `gmail.send` scope. [Gmail scope reference](https://developers.google.com/workspace/gmail/api/auth/scopes)

## Gmail consent and smoke test

1. Enable the Gmail API in the same Google Cloud project. In **Data Access**, add the Gmail read and compose scopes above. In **Clients**, register `http://localhost:3000/api/google/gmail/callback` or the exact HTTPS equivalent based on `WEB_ORIGIN`.
2. Add `AIDE_GOOGLE_GMAIL_ENABLED=true` to the ignored owner `.env`. Reuse the OAuth client configuration and token encryption key, and keep `SANDBOX_PUBLIC=false`.
3. Restart Aide, sign in to the owner workspace, and click **Connect Gmail**. If the Testing-mode grant expires or is revoked, click **Reconnect Gmail** and grant consent again.
4. Run `pnpm google:check` to see the refresh status. Run `pnpm google:smoke` to search the inbox and read one message if available. The command prints status flags without exposing message contents or recipient addresses.
5. To create a persistent sample draft addressed to the connected mailbox, run `pnpm google:smoke --gmail-draft`. To send a sample to that same mailbox, explicitly run `pnpm google:smoke --gmail-send-self`. Gmail supplies the address through the authenticated profile.
