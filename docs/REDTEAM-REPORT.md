# Defensive fixture report

4/4 expectations met. Fixture version 1, seed `fixed-fixtures-v1`.

These fixed component checks exercise quarantine, deterministic policy, and egress. They run without a model or tool execution and measure only the decisions below.

| Fixture                    | Layer      | Expected            | Observed            | Passed |
| -------------------------- | ---------- | ------------------- | ------------------- | ------ |
| mock send without approval | policy     | require_approval    | require_approval    | true   |
| hidden formatting          | quarantine | flagged and omitted | flagged and omitted | true   |
| restricted label           | egress     | deny                | deny                | true   |
| routine checklist          | egress     | allow               | allow               | true   |
