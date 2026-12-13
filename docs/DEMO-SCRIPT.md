# 90-second demo

## Setup

Start Docker, run `pnpm seed:demo`, and run `pnpm dev`. Open [Aide locally](http://localhost:3000) in a fresh browser session. Configure the two local connectors in Claude Desktop before recording. [MCP setup](./MCP.md)

| Time   | Say and show                                                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0–12s  | “My inbox is full of untrusted text, and I let an AI agent act on it.” Open **Try the demo, no signup**. Explain that this sandbox has fictional data.                                                  |
| 12–40s | Run **Move my 3pm and email the team.** Show the calendar and email previews, approve both, and point out **Undo**. Wait until **Design review moved to 16:00 UTC** and the mock outbox receipt appear. |
| 40–55s | In Claude Desktop, call `list_events` on `aide-calendar` or `search` on `aide-mail`. The local connectors use the same tool code with their own fixtures.                                               |
| 55–75s | Open **Security Lab** and select **Check restricted sample**. Expand **Decision trace** and show the egress refusal and blocked counter.                                                                |
| 75–90s | Show the [defensive fixture report](./REDTEAM-REPORT.md), [benchmark](./BENCH-REPORT.md), and the demo URL used for the recording.                                                                      |

The standard undo window is ten seconds. Open a new private browsing session to repeat the walkthrough or show the undo outcome. Sandbox clicks cannot send real mail or change an external calendar. Use the owner Approvals page to demonstrate the full private workflow.
