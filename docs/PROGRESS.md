# Progress

## Step 1

Added the pnpm workspace, strict TypeScript configuration, the Next.js shell, the Express health endpoint, shared health schema, local Compose services, and CI checks.

Verified Compose startup, MongoDB replica-set readiness, Redis connectivity, and the browser's API online badge on dedicated loopback ports.

## Step 2

Added local owner enrollment, Better Auth sign-in and sign-out, protected web routes, and signed sandbox sessions. MongoDB stores a separate world per visitor and applies expiry and limits. Index bootstrap and shared document and run-event schemas prepare later steps.

## Step 3

Seeded new sandbox sessions with Sam Rivera's mock world and added calendar and mail tool servers on MCP 2026-07-28. The local HTTP handlers use fresh protocol instances, while explicit revisions and draft data carry context across requests. Both package suites run in the shared push and CI gate.

## Step 4

Added a checkpointed LangGraph task runner, session-scoped SSE replay and cancellation, and an Assistant timeline in the demo and owner workspaces. The runner reads isolated mock calendar and mail data over MCP and streams its answer. The shared push and CI gate runs the graph and task API tests.

## Step 5

Added deterministic tool decisions, owner trust modes, immutable MongoDB policy versions, and expiring team-mail grants. Agent tool calls now record and stream a decision before execution. The owner Trust page can change settings, revoke grants, and preview decisions.

## Step 6

Added owner mock-action previews, checkpointed approval, editable drafts, and revision-checked decisions. The BullMQ worker applies mock actions after the undo window. Each approval outcome and effect is recorded in MongoDB.

## Step 7

Added tool-free extraction, bounded source normalization, a fixed-vocabulary planner input, quarantine risk decisions, and deterministic egress screening in both approval and worker paths. Added guard notices to the Assistant and scoped guard activity records.

## Step 8

Added a mock-only public mode with Redis request limits and a shared task budget. Security Lab runs fixed egress fixtures and records session-scoped results. Added a nonce-based public browser CSP and a Playwright smoke test to the shared verification gate.

## Step 9

Added a MockLLM task benchmark for calendar and inbox reads, offline web and custom-tool fixtures, and a defensive fixture report covering quarantine, policy, and egress. The public sandbox integration test verifies read-only behavior and trace isolation across real sessions. All suites run through the shared verification gate.

## Step 10

Added opt-in owner Calendar consent with PKCE, encrypted refresh-token storage, and an authenticated read-only endpoint for timed events. The public sandbox continues using mock data. See [Google Calendar setup](GOOGLE-SETUP.md) for owner configuration.

Added Gmail consent and reconnect, Calendar and Gmail smoke checks, live writes through the owner approval and undo window, and subject-restricted Google MCP reads. Provider behavior is tested with mocked Google responses. Live consent and delivery require a configured test account.

## Step 11

Added an owner-scoped MCP approval preview with an Apps resource, text fallback, and stateless form elicitation. Added build and pack scripts for the MCP servers. Client compatibility is tested with the MCP TypeScript SDK.

Inspector CLI verified tool discovery and a read call against both compiled stdio servers. Playwright verified the approval iframe handshake and plain-text rendering. All three npm tarballs were built and inspected locally. A manual Claude Desktop connector run remains unverified.

## Step 12

Added owner web research with guarded citations, MCP utilities, and social publishing through the approval queue. The mock account is the default. Dedicated followers-only Mastodon test posts, Brave search, and public HTTPS page reads have separate private-instance opt-ins.

## Step 13

Set `AIDE_MORNING_BRIEF_ENABLED=true` on a private instance and restart the API, web app, and worker. BullMQ schedules the owner’s brief daily at 08:00 UTC. The card shows overlaps on the mock calendar and drafts replies to fixture mail without a matching reply in the mock outbox. **Do it** opens the normal pending approval. The scheduler only saves the brief.

MCP Tasks (SEP-2663) lets a client opt into an asynchronous request and poll for its result. The morning brief starts on a schedule without an MCP client request, so the worker uses BullMQ for scheduling and the existing owner approval flow for consent. A future client-initiated, long-running MCP tool could use the extension. [MCP Tasks specification](https://tasks.extensions.modelcontextprotocol.io/specification/2026-07-28/tasks)

## Step 14

Private owner approvals can send a mobile review link. The mock sink is the default. Telegram and WhatsApp Cloud API are independent opt-ins. The link expires after five minutes, requires owner sign-in, and applies to one pending version of the approval. An explicit **Approve** tap uses the same policy, transaction and undo window as the approval board. [Mobile approvals setup](./MOBILE-APPROVALS.md)

## Step 15

Added optional OpenTelemetry tracing, MCP trace context, per-task token totals and configurable cost estimates. The owner Usage page shows recorded usage and trace IDs. Task explanations use the emitted plan, policy and guard events. [Tracing and usage setup](./OBSERVABILITY.md)

## Step 16

Added the release demo seed, a session-scoped approval walkthrough, and browser checks for preview, approval, undo, isolation, and restricted-mail refusal. The release documentation describes the demo and its trust boundaries. Create the `v1.0.0` tag on the reviewed release commit after required GitHub checks pass.
