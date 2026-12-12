# Architecture

| Component            | Responsibility                                                                         |
| -------------------- | -------------------------------------------------------------------------------------- |
| Next.js web app      | Workspace, sandbox, approval previews, and live task timeline                          |
| Express API          | Owner authentication, signed sandbox sessions, policy, event stream, and MCP resources |
| MongoDB              | Session state, runs, policy versions, approvals, checkpoints, and mock effects         |
| Redis and BullMQ     | Public quotas and private delayed approval processing                                  |
| LangGraph and AI SDK | Plan and stream read-only assistant tasks using the configured model                   |
| MCP servers          | Calendar, mail, research, utilities, social previews, and approval resources           |

1. A task resolves an owner or sandbox principal before reading data.
2. Untrusted content passes through quarantine. The planner receives validated facts and can choose from registered reads.
3. The API evaluates policy before dispatching a tool. MongoDB stores events, and the web timeline reads them over SSE.
4. Owner writes start on the Approvals page. The worker processes the current decision after the undo deadline and records the result. Provider writes are private opt-ins.
5. The sandbox hero uses a fixed pair of proposals and updates its session document after approval. Once the undo deadline passes, the next sandbox request materializes the fixture result. The public process has no live provider credentials.

See [Threat model](./THREAT-MODEL.md), [MCP setup](./MCP.md), and [Observability](./OBSERVABILITY.md).
