# Interview Q&A

## Step 1

**Why does the health API return 503 when MongoDB or Redis is unavailable?**

The API can accept HTTP requests while a dependency is down. The readiness response reports each dependency individually and uses 503 when either probe fails.

**How do you test dependency failures without running infrastructure?**

The Express app receives two probe functions. The Supertest suite supplies probes that resolve or reject, exercising routing, CORS, validation, and error responses through HTTP.

**Why use a single-node MongoDB replica set locally?**

It provides the replica-set behavior required for future transaction work. Compose initializes the member and waits until it can accept writes.

## Step 2

**What prevents an anonymous visitor from reading another workspace?**

The API verifies the HMAC on the HTTP-only cookie and derives the MongoDB session lookup from that cookie. Caller-supplied IDs do not select a workspace.

**How do you enforce limits when requests arrive concurrently?**

MongoDB checks the count and token balance and applies both updates in a single document operation. The TTL index removes expired records in the background, and each lookup also checks the expiry date.

**How do you keep owner signup private?**

The HTTP app exposes sign-in, sign-out, and identity. The registration command creates the owner directly through Better Auth, and the database enforces a unique owner slot.

## Step 3

**How can a tool apply a preview when MCP is stateless?**

Calendar writes carry the event ID and revision. Mail sends carry the draft ID and contents. A fresh protocol server can validate either against the provider without reading transport session state.

**How are read tools and previews tested?**

The official SDK client calls each tool, and the contract suite compares provider snapshots before and after reads and previews. Write tests check stale calendar revisions and repeated mail sends.

**What changes when the mock provider is replaced?**

The tools bind to typed calendar and mail interfaces. A replacement provider implements those contracts. Authorization and approval have to be enforced independently of annotations.

## Step 4

**How does the browser recover missed timeline updates?**

Each persisted event gets a sequence ID. EventSource resends its last seen ID on reconnect, and the API reads later events from MongoDB in order.

**What does cancelling a task do?**

The API checks the task owner, then aborts the active run. The graph, model, and MCP client receive the signal, and the timeline receives a cancellation event.

**Why use both checkpoints and an event log?**

LangGraph checkpoints record execution state. The event log gives the UI a durable stream with a simple replay cursor.

## Step 5

**Can changing a prompt override a policy outcome?**

No. The policy checks a trusted tool registry, settings, data sensitivity, recipients, clock, and grant scope. The runner persists the decision before invoking a tool.

**How do grants expire and get audited?**

The repository filters expired and revoked grants and the pure policy checks expiry against the supplied clock. A grant-backed authorization is recorded with the grant ID and policy version.

**Why keep old policy versions?**

A decision can be traced to the policy that produced it. A unique principal and version index also prevents concurrent edits from silently overwriting one another.

## Step 6

**Why can the API and worker stop at different times?**

The API writes the approval state to MongoDB. The worker schedules from that record and resumes the graph from its checkpoint. A delayed job carries the approval ID, and the worker reads the current decision before execution.

**What keeps a retry from sending the same message again?**

The unique idempotency key, approved mock effect, and final state are written in one MongoDB transaction. Retries can see the completed key or terminal state.

**How do edits and Undo stay safe?**

Edits regenerate the card and increment its version. Approval requires that exact version. Undo checks the deadline and atomically changes the status before attempting to remove the Redis job.

## Step 7

**What gets from an inbox message into the planner?**

The extractor emits validated sender categories, intent labels, dates, and requested-action categories marked as data. The guarded MCP view also uses derived fields. The planner receives no inbox prose.

**Why enforce egress in both the approval API and the worker?**

The API can explain a block before saving an approval. The worker checks the final payload inside the transaction before it writes to the mock outbox.

**Can the quarantine detect every malicious instruction?**

No. Its signals are heuristic. Fixed-vocabulary facts, authoritative tool permissions, explicit approval, and egress checks provide separate enforcement.

## Evaluation and abuse resistance · Steps 8–9

**What does the red-team report establish?**

It records which expected checks passed on fixed inputs. The benchmark separately checks mock task output and records its local timing. Neither result estimates performance on unseen inputs.

## Providers and interoperability · Steps 10–12

**How are provider access, MCP access, and write permission different?**

The Google connection holds provider consent. An MCP resource checks its own audience and scope. Aide’s private approval flow rechecks the destination and policy before an approved write.

**How does research keep retrieved text separate from the answer?**

It fetches bounded public HTTPS content and derives fixed facts through quarantine. The UI renders the resulting source links as citations.

## Proposals and mobile approval · Steps 13–14

**What prevents a scheduled proposal or a notification link from running an action on its own?**

The scheduler stores suggestions. A signed link opens an owner-only preview. An explicit approval and the undo deadline govern execution.

## Observability and release · Steps 15–16

**How can you show why a task was blocked?**

The explanation shows recorded policy reasons and guard notices. Optional traces connect the task to its MCP calls or connect a private approval to the worker.

**What does the public demo prove?**

The browser tests verify previews, approval, undo, and session isolation for the fixed public fixture. They also check that the restricted sample is refused. Private provider writes have separate coverage.
