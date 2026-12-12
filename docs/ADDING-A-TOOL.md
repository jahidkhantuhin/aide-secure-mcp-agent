# Adding an MCP tool

1. Define and validate inputs with a Zod schema. Register the tool on its MCP server, using annotations that reflect its side effects.
2. Add the tool name and tier to `packages/shared/src/policy.ts`. Add a policy decision wherever the app invokes the tool. Local MCP development fixtures run separately from the browser agent.
3. For a tool that changes state, define the action and preview in the shared approval schema. Revalidate the input and policy when the owner approves. Execute after the undo window and handle replays without duplicating effects.
4. For retrieved content, derive fixed facts through quarantine. Keep source citations alongside those facts and render links as links and text as text.
5. Put contract tests in the package's `test` script and run `pnpm check`. Test missing or invalid input, policy refusal, and replay where applicable.
