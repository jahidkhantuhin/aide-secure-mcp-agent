# MCP calendar and mail

Aide uses MCP `2026-07-28` over Streamable HTTP with `@modelcontextprotocol/server` 2.4.0 and `@modelcontextprotocol/node` 2.1.2. The SDK creates a fresh protocol server for each HTTP request. The calendar and mail endpoints share one in-memory mock world in the local API process. It is separate from browser sandbox sessions. Restart the API to reset it.

| Endpoint        | Read                            | Preview          | Mock write     |
| --------------- | ------------------------------- | ---------------- | -------------- |
| `/mcp/calendar` | `list_events`, `find_free_time` | `propose_change` | `apply_change` |
| `/mcp/mail`     | `search`, `read`                | `create_draft`   | `send`         |

Calendar moves carry an event ID and expected revision. The mail preview returns a draft ID and its contents, both of which are passed to `send`. The sent item is recorded in the connector's mock outbox. Tool annotations describe behavior for clients. Use the browser Approvals workflow to demonstrate Aide's owner approval gate.

## MCP Inspector

Run `pnpm install` and `pnpm dev` from the repository root. Open a second terminal and launch the Inspector against the default API port.

```sh
npx @modelcontextprotocol/inspector --server-url http://127.0.0.1:4000/mcp/calendar --transport http
```

Connect, select **Tools**, and list the tools. Try `list_events` with start `2026-11-24T14:00:00Z` and end `2026-11-24T18:00:00Z`. For mail, connect to `http://127.0.0.1:4000/mcp/mail` and call `search` with query `design`. [Official Inspector guide](https://modelcontextprotocol.io/docs/tools/inspector)

## Claude Desktop

After `pnpm install`, build both servers with `pnpm --filter @aide/mcp-calendar --filter @aide/mcp-mail build`. Open **Settings → Developer → Edit Config** in Claude Desktop. Add these entries under `mcpServers` and replace `D:/GITHUB/aide-secure-mcp-agent` if your checkout is elsewhere. Use an absolute Node executable path for `command` if Desktop cannot resolve `node`.

```json
{
  "mcpServers": {
    "aide-calendar": {
      "command": "node",
      "args": [
        "D:/GITHUB/aide-secure-mcp-agent/packages/mcp-calendar/dist/stdio.js"
      ]
    },
    "aide-mail": {
      "command": "node",
      "args": [
        "D:/GITHUB/aide-secure-mcp-agent/packages/mcp-mail/dist/stdio.js"
      ]
    }
  }
}
```

Restart Claude Desktop and look for **aide-calendar** and **aide-mail** in the local connectors. Each stdio child gets its own mock world. The SDK contract tests exercise both stdio entry points. [Official Claude Desktop configuration guide](https://modelcontextprotocol.io/docs/develop/connect-local-servers)

## Protected HTTP resources

Set `AIDE_MCP_ISSUER`, `AIDE_MCP_JWKS_URL`, and `AIDE_MCP_ORIGIN` together to require OAuth bearer tokens on the HTTP mock resources. Configure the authorization server to issue RS256 JWT access tokens with the exact HTTPS resource URL as the audience and `mcp:calendar` or `mcp:mail` as the scope. For example, the calendar audience is `https://mcp.example.test/mcp/calendar`. The API remains bound to loopback. A deployment proxy must forward to it using its localhost host validation requirements.

The protected resource publishes metadata at `/.well-known/oauth-protected-resource/mcp/calendar` and `/.well-known/oauth-protected-resource/mcp/mail`. Clients discover the issuer there. The API validates the token signature, issuer, audience, expiration, and scope. Use an MCP client that validates the authorization-response issuer and binds registration credentials to the issuing authorization server. Google Workspace tokens belong to the provider integration and are separate from MCP bearer tokens. [MCP SDK authorization guidance](https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28#auth-on-2026-07-28)

Set `AIDE_MCP_GOOGLE_SUBJECT` to the owner's exact subject at that issuer to expose `/mcp/google/calendar` and `/mcp/google/mail`. Issue access tokens for their exact resource URL and matching calendar or mail scope. Connect the corresponding Google account through the owner workspace first. The Google tools expose timed Calendar events with structured title facts, Gmail search references, and guarded Gmail metadata. Use the Approvals page for Google writes.

## Approval preview app

Set `AIDE_MCP_APPROVALS_SUBJECT` to the owner's exact issuer subject. Connect to `/mcp/approvals` using a token for that resource and scope `mcp:approvals`. Expand **Approval ID** on a card in Aide and pass that UUID to `preview_approval`. An Apps-capable host can render the linked sandboxed HTML card. Other hosts receive text. Leave out the ID to test form elicitation on a capable client, or pass the ID directly on a client without form support.

The preview is read-only. Review and resolve the full request in Aide's Approvals page. [MCP Apps lifecycle](https://apps.extensions.modelcontextprotocol.io/api/documents/overview.html) · [MCP input-required flow](https://ts.sdk.modelcontextprotocol.io/v2/servers/input-required)

<!-- GIF placeholder for the MCP Inspector tool and resource preview -->
<!-- GIF placeholder for the Claude Desktop local connector -->

## Package the servers locally

Run `pnpm --filter @aide/mcp-calendar pack`, `pnpm --filter @aide/mcp-mail pack`, or `pnpm --filter @aide/mcp-approvals pack` to create a local tarball. Calendar and mail include executable stdio entry points and ship mock data. Approvals exports a hosted handler that requires an owner-scoped lookup. The package manifests include the MCP registry names and compiled entry points.

## Research, utilities, and social previews

The private API exposes `/mcp/research`, `/mcp/utils`, and `/mcp/social`. When bearer protection is configured, use the corresponding `mcp:research`, `mcp:utils`, or `mcp:social` scope and resource audience. Research returns source URLs and guarded facts. Set `AIDE_SEARCH_PROVIDER=brave` and `AIDE_BRAVE_SEARCH_API_KEY` to use Brave search. Set `AIDE_LIVE_WEB_FETCH=true` to allow HTTPS page reads with address validation and pinned connections. The default search and page fixture work offline. [Brave Search API](https://api-dashboard.search.brave.com/documentation/services/web-search)

For a Brave key, sign up in the Brave Search API dashboard, verify your email, activate a search plan under **Plans**, and create a key under **API Keys**. Put the key in Aide’s ignored root `.env` and restart `pnpm dev`. **Workspace → Web research** will show **Live · Brave**. Its cards show provider snippets, while the MCP tools return guarded facts and source URLs. [Brave quickstart](https://api-dashboard.search.brave.com/documentation/quickstart)

For Tavily, sign up on the **Researcher** free plan and copy your search API key into the ignored root `.env`. Set `AIDE_SEARCH_PROVIDER=tavily` and `AIDE_TAVILY_SEARCH_API_KEY`, then restart `pnpm dev`. **Workspace → Web research** will show **Live · Tavily**. Aide uses basic search and requests up to five results per query. [Tavily pricing](https://www.tavily.com/pricing) · [Tavily search API](https://docs.tavily.com/documentation/api-reference/endpoint/search)

In the owner workspace, search for **design review** and inspect **Sources**. In **Approvals**, choose **Publish to the mock social account** to preview a draft and request publication. The worker publishes only after approval and the undo window. See [Adding an MCP tool](ADDING-A-TOOL.md).

### Dedicated Mastodon test account

1. Create a dedicated test account on a Mastodon instance you trust. Grant its user token the `profile` and `write:statuses` scopes. Use the account ID returned by `GET /api/v1/accounts/verify_credentials`. [Mastodon scopes](https://docs.joinmastodon.org/api/oauth-scopes/#profile) · [Verify credentials](https://docs.joinmastodon.org/methods/accounts/#verify_credentials)
2. In the ignored root `.env`, set `AIDE_MASTODON_TEST_ENABLED=true`, `AIDE_MASTODON_TEST_ORIGIN` to the instance's HTTPS origin, `AIDE_MASTODON_TEST_ACCOUNT_ID` to the ID, and `AIDE_MASTODON_TEST_TOKEN` to the token. Keep `SANDBOX_PUBLIC=false`. Restart the API, worker, and web app.
3. In **Approvals**, select **Post to the Mastodon test account**. Confirm the previewed handle and instance. Approve and wait for the undo window to end, then verify the post from the test account. Posts are followers-only and the test flow rejects mentions. [Mastodon status API](https://docs.joinmastodon.org/methods/statuses/#create)

The worker checks that the approved account still matches the token and submits the approval ID as an idempotency key. If Mastodon cannot confirm the result, check the account before requesting another post.
