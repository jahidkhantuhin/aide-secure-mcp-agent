# Observability

Open **Workspace → Usage** to view the latest 25 tasks with recorded usage. Aide adds provider-reported input and output tokens from planning and response generation. Mock tasks make no model API calls and cost $0. Set both `AIDE_INPUT_USD_PER_MILLION_TOKENS` and `AIDE_OUTPUT_USD_PER_MILLION_TOKENS` to estimate the configured model’s cost. The estimate applies flat rates to reported tokens, so provider billing can differ for caching, retries, or special tiers. Missing reports are marked incomplete and unpriced tasks have no estimate. Earlier tasks have no usage record.

To enable local traces, run `docker compose --profile tracing up -d jaeger`, set `AIDE_OTLP_TRACES_URL=http://127.0.0.1:14318/v1/traces` in the root `.env`, and restart the API and worker. Jaeger combines the OTLP collector and viewer in one opt-in service. Open [Jaeger](http://localhost:16686) and select the `aide-api` service or look up the trace ID from Usage. Traces are held in memory in the local viewer. [Jaeger setup](https://www.jaegertracing.io/docs/2.23/getting-started/)

Run a calendar or inbox task to see quarantine, model planning, policy and MCP spans. The client injects W3C `traceparent` and optional `tracestate` via MCP `_meta`, and the calendar and mail servers extract them before running the tool. Trace attributes omit prompts, message content, tool arguments and arbitrary baggage. An approval request trace joins the wait and policy recheck in the API with execution in the worker. [MCP specification release notes](https://blog.modelcontextprotocol.io/posts/2026-07-28/)

Expand **Why did Aide do that?** on a task to see its actual plan, policy outcomes and guard notices. Approval previews show their stored decision reasons.
