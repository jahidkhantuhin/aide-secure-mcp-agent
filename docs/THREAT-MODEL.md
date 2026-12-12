# Threat model

## Assets and trust boundaries

Protect owner sessions and provider credentials, private calendar and mail data, approval state, policy records, and the integrity of audit events. Treat every inbox, calendar, webpage, and social fragment as untrusted. The public sandbox, private owner API, MCP clients, and live providers have separate access boundaries.

| Threat                                               | Mitigation                                                                                        | Residual risk                                                                                                   |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Untrusted text steers a privileged action            | Quarantine extracts bounded facts. Tool policy and egress checks govern capability and data flow. | Heuristics can miss novel inputs. Valid facts can still be wrong or misleading.                                 |
| One visitor accesses another demo or owner record    | Signed cookies, expiry, principal-scoped lookups, and public-mode restrictions                    | A stolen active owner session can exercise the owner’s permissions.                                             |
| Approval replay, tampering, or changes after preview | Version checks, signed mobile links, destination revalidation, and idempotent mock execution      | External provider failures can leave an outcome uncertain. Verify the provider before attempting another write. |
| Research fetches internal resources                  | HTTPS validation, public DNS checks, pinned connections, no redirects, and response limits        | Network controls and dependency updates remain necessary.                                                       |
| Demo abuse exhausts shared resources                 | Per-session and global limits, isolated fixture data, and mock-model allowance                    | An attacker can still spend the shared demo allowance or cause availability pressure.                           |

The [defensive report](./REDTEAM-REPORT.md) measures a fixed set of checks. It provides evidence for those fixtures.
