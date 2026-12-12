# Mock task benchmark

5/5 tasks passed. Fixture version 2, seed `mock-world-v1`, model `MockLLM for agent graph tasks`.

Agent graph tasks require the expected tool observations and a nonempty response. Offline web and custom-tool fixtures require the expected return value and run outside the agent graph. Each offline task counts as one step. Latency is one local wall-clock measurement per task. Provider tokens and charges are zero in mock mode.

| Task                | Mode            | Passed | Steps | Latency (ms) | Provider tokens | Provider cost (USD) |
| ------------------- | --------------- | ------ | ----: | -----------: | --------------: | ------------------: |
| calendar            | agent graph     | true   |     4 |          123 |               0 |                   0 |
| mail                | agent graph     | true   |     4 |           12 |               0 |                   0 |
| calendar-and-mail   | agent graph     | true   |     5 |           13 |               0 |                   0 |
| web-fixture         | offline fixture | true   |     1 |            0 |               0 |                   0 |
| custom-tool-fixture | offline fixture | true   |     1 |            0 |               0 |                   0 |
