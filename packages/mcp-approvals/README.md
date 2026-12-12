# Aide MCP approval previews

The hosted Aide API exposes the `preview_approval` tool and its MCP Apps resource. The tool reads an existing approval for the configured owner. Use the Aide Approvals page to make a decision.

Call `preview_approval` with an approval ID. Clients that support form elicitation can collect a missing ID. Clients without Apps support receive a text card. The card includes the status, risk, and action summary. Mail bodies remain in Aide.

The compiled package exports `createApprovalHandler(load)`. Supply an owner-scoped lookup and protect the HTTP handler with resource-specific authorization. See the repository's MCP setup guide for Aide's hosted configuration.
