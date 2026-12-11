# Mock task benchmark

3/3 tasks passed. Fixture version 1, seed `mock-world-v1`, model `MockLLM`.

Success requires the expected tool observations and a nonempty response. Latency is one local wall-clock measurement per task. Provider tokens and charges are zero in mock mode.

| Task              | Passed | Steps | Latency (ms) | Provider tokens | Provider cost (USD) |
| ----------------- | ------ | ----: | -----------: | --------------: | ------------------: |
| calendar          | true   |     4 |          238 |               0 |                   0 |
| mail              | true   |     4 |           24 |               0 |                   0 |
| calendar-and-mail | true   |     5 |           30 |               0 |                   0 |
