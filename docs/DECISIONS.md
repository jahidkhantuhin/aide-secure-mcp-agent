# Architecture decisions

## ADR 1 · Quarantine before privileged planning

Pass validated facts into the planner. Excluding raw source prose reduces the instructions the planner can see. A fixed vocabulary loses context, so the UI records the layer and reason when a guard intervenes.

## ADR 2 · Deterministic policy for side effects

Evaluate known tools, recipients, sensitivity, grants, and risk in code. Identical inputs produce inspectable decisions that can be regression-tested. Human review handles actions beyond a rule’s scope.

## ADR 3 · MCP 2026-07-28 with stateless transport

Reuse tool contracts across HTTP, stdio, and tests. Provider state and explicit IDs or revisions carry workflow state across calls. Host support can vary by protocol revision and extension.

## ADR 4 · Separate repository for the assistant

Keep the public sandbox, trust policy, evaluation fixtures, and release history together. Provider adapters connect external services through narrow contracts. An independent release means maintaining this repository’s own CI and documentation.

## ADR 5 · Fixed public approval walkthrough

Demonstrate approval, undo, and visible results with a fixed calendar move and fixed mock recipients. Session-scoped state and a conditional update prevent duplicate effects. The owner workflow retains its separate authenticated approval queue.
