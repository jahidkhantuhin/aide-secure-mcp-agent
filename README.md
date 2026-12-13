# Aide

**Agents that ask before they act.**

Aide is a personal AI assistant that reads untrusted inbox and calendar content, explains its decisions, and asks for human approval before owner actions. Its public demo uses fictional data and mock-only actions.

[![M8ven Score](https://m8ven.ai/badge/mcp/jahidkhantuhin-aide-secure-mcp-agent-9kzxga?v=aa99b3b248946df2d67d21940213dea5)](https://m8ven.ai/mcp/jahidkhantuhin-aide-secure-mcp-agent-9kzxga?s=readme)
[![CI](https://github.com/jahidkhantuhin/aide-secure-mcp-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/jahidkhantuhin/aide-secure-mcp-agent/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

![Animated walkthrough of Aide's owner workspace, approvals, trust settings, and public sandbox, using sample data.](docs/aide-overview.gif)

**Run locally:** `pnpm install` → `docker compose up -d --wait` → `pnpm seed:demo` → `pnpm dev` → open [http://localhost:3000](http://localhost:3000). The links below are local routes that require the app to be running.

[Open the demo](http://localhost:3000) · [Open Security Lab](http://localhost:3000/security-lab) · [90-second walkthrough](docs/DEMO-SCRIPT.md)

## What it does

- Explore a no-signup sandbox with isolated fictional calendar, inbox, and social data.
- Review a fixed calendar move and mock email proposal, approve or undo, and inspect the resulting mock state.
- Inspect quarantine notices, deterministic policy decisions, and streamed task timelines.
- Connect Google Calendar and Gmail on a private owner instance for account reads and approval-gated actions.
- Search with offline fixtures by default, or configure Brave or Tavily for owner-only live research. Optional integrations include test-account Mastodon publishing and Telegram or WhatsApp approval notifications.

## Tech stack

- **Frontend:** Next.js 16, React 19, Tailwind CSS 4, TypeScript.
- **Backend:** Express 5, Node.js, Zod 4, LangGraph, AI SDK, Model Context Protocol SDK.
- **Data and jobs:** MongoDB 8, Redis 8, BullMQ.
- **Models and observability:** MockLLM by default; optional Gemini or Ollama for the owner assistant; OpenTelemetry tracing.
- **Verification:** Vitest, Playwright, ESLint, TypeScript, pnpm workspaces.

## Architecture

```mermaid
flowchart LR
    Browser[Next.js browser app] --> API[Express API]
    API --> Auth[Owner or signed sandbox session]
    Auth --> Guard[Quarantine and deterministic policy]
    Guard --> Agent[Read-only assistant tools]
    Agent --> Mongo[(MongoDB)]
    API --> Queue[Redis and BullMQ]
    Queue --> Worker[Approval worker]
    Worker --> Effects[Mock effects or opted-in Google actions]
    API --> MCP[Stateless MCP endpoints]
```

The public sandbox uses a signed session and isolated mock world. Owner tasks resolve the authenticated principal before accessing account data. Untrusted sources are reduced to validated facts before planning. Policy checks precede tool dispatch. Owner writes go through the approval queue and undo window. See [Architecture](docs/ARCHITECTURE.md) and the [threat model](docs/THREAT-MODEL.md).

## Engineering decisions

- **Quarantine before planning:** pass bounded, typed facts to the assistant instead of raw retrieved prose. This limits context but can discard useful detail.
- **Deterministic policy:** evaluate tool, recipient, sensitivity, grant, and risk rules in code so decisions have inspectable reasons and repeatable tests. Rules require maintained coverage.
- **Stateless MCP transport:** carry provider state and workflow identifiers explicitly across requests. This simplifies server lifecycle but makes callers responsible for carrying context.
- **Fixed public walkthrough:** use session-scoped fixture data and conditional updates to demonstrate preview, approval, and undo without live provider credentials.

See [architecture decisions](docs/DECISIONS.md) and [technology comparisons](docs/TECH-NOTES.md).

## Getting started

**Prerequisites:** Node.js 24 (or the repository's declared minimum, Node.js 22.12), Corepack with pnpm 10.32.1, and Docker Compose. The sample `.env.example` defaults support the local mock demo. Copy it to `.env` to customize configuration.

```sh
pnpm install

docker compose up -d --wait
pnpm seed:demo
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The API health endpoint is [http://127.0.0.1:4000/health](http://127.0.0.1:4000/health). Mailpit is available at [http://127.0.0.1:8125](http://127.0.0.1:8125). Compose services bind to loopback. MongoDB uses port 27027, Redis 6389, Mailpit SMTP 1125, and Mailpit UI 8125.

To sign into the private owner workspace, set `AIDE_SESSION_SECRET` to a persistent random secret of at least 32 characters and set `AIDE_OWNER_EMAIL`, `AIDE_OWNER_NAME`, and `AIDE_OWNER_PASSWORD` in the root `.env`. Register the owner with:

```sh
pnpm owner:register
```

Remove the registration password from the environment after use, then restart `pnpm dev` and sign in. Optional providers and credentials are documented in [.env.example](.env.example), [Google setup](docs/GOOGLE-SETUP.md), and [MCP setup](docs/MCP.md).

## Usage

### Public demo

Choose **Try the demo, no signup**. Each session gets its own fictional mailbox, calendar, and social data. The default session lifetime is one hour and the default per-session rate limit is 30 requests per minute. Run **Move my 3pm and email the team** to inspect both previews, approve them, and see the fixture result after the undo window. The public sandbox uses MockLLM and does not perform live provider writes.

### Owner workspace and approvals

Register and sign in as an owner to connect Google accounts or configure optional services. The Workspace Assistant can read connected Calendar and Gmail data. Calendar changes and Gmail sends use the Approvals page and undo window when enabled. Free-form assistant tasks remain read-only. See the [workspace testing guide](docs/WORKSPACE-TEST-GUIDE.md) and [Google setup guide](docs/GOOGLE-SETUP.md).

### Trust settings and security checks

In **Trust settings**, set `list_events` to **Ask first**, then request a Calendar read in Workspace. The decision trace should record the approval requirement and the read should stop. Restore **Read-only** to permit the read. The [Security Lab](http://localhost:3000/security-lab) runs fixed restricted and routine mail fixtures without sending mail. Review [the threat model](docs/THREAT-MODEL.md) and [defensive fixture report](docs/REDTEAM-REPORT.md).

### MCP and web research

The local API exposes Streamable HTTP MCP endpoints for calendar, mail, research, utilities, social, and approval previews. Local calendar and mail servers also have stdio builds. The mock research provider works offline. Brave and Tavily search, public HTTPS page fetches, Google account access, Mastodon test posting, and Telegram or WhatsApp notifications require separate private-instance configuration. See [MCP setup and examples](docs/MCP.md).

## Testing and quality

```sh
pnpm check
```

The shared check runs ESLint, workspace TypeScript checks, MongoDB/Redis-backed package test scripts, and workspace builds. The web test script installs Chromium and runs Playwright. GitHub Actions and the Husky pre-push hook use the shared check. Docker Compose must be available. To run package tests directly with the Compose test services configured, use `pnpm test` after setting `TEST_MONGODB_URI` as shown in `.env.example`.

The repository also includes reproducible fixed reports: [agent evaluation](docs/BENCH-REPORT.md) and [defensive fixtures](docs/REDTEAM-REPORT.md). Run `pnpm bench` and `pnpm redteam` to regenerate them. The published counts describe these fixtures, not a broad security certification or production benchmark.

## Limitations and roadmap

- The public sandbox uses fictional data, mock tools, and bounded request and task budgets. It does not connect to Google accounts.
- Quarantine uses deterministic signals and bounded extraction. It can miss novel attacks, misclassify benign content, and does not render pages in a browser to determine visual visibility.
- Cancellation and task execution are local to the running API process. A restart does not automatically resume an interrupted task.
- Optional integrations require provider credentials and have not all been exercised as live smoke tests. Manual Claude Desktop connector verification remains outstanding.
- The hosted sandbox and demo recording are not published. The demo links above are local URLs.

Planned work includes publishing a hosted demo and recording, expanding live-provider smoke checks, and tracking MCP host compatibility.

## License

MIT. See [LICENSE](LICENSE).

## Author

Jahid Khan Tuhin · Full Stack JavaScript Engineer · [LinkedIn](https://www.linkedin.com/in/jahidkhantuhin/).
