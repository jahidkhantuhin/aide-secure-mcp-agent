# Google Calendar read-only setup

This owner-only integration reads timed events from the primary Calendar. The Assistant, approval worker, and MCP development endpoints still use mock records.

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

The Calendar write adapter sends an ETag-based conditional update. The Gmail adapter supports search, raw message reads, plain-text MIME drafts, and sending with separate token callbacks. The current owner workspace and its approval flow use mock writes. Live Calendar writes and Gmail access require a completed connection and approval integration.

Gmail read access uses the restricted `gmail.readonly` scope. Draft management uses the restricted `gmail.compose` scope, which also grants send access at Google. Direct sends can use the narrower, sensitive `gmail.send` scope. [Gmail scope reference](https://developers.google.com/workspace/gmail/api/auth/scopes)
