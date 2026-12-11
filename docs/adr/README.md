# Architecture decision records

ADR-0001 through ADR-0007, ADR-0011 and ADR-0012 are accepted and govern implementation. Read all records every new coding session, including superseded decisions, for rationale and history. For material change, append a new numbered record. After explicit human acceptance, update status/index and mark prior record Superseded with successor link when applicable; preserve original context and decision. Do not edit accepted rationale retroactively. Keep status updates and successor links in same change. A proposal is not authorization to implement a conflicting design.

| ID | Title | Status |
|---|---|---|
| [ADR-0001](0001-langgraph.md) | LangGraph and durable human-in-the-loop | Accepted |
| [ADR-0002](0002-tool-ports.md) | Typed tools over authoritative service adapters | Accepted |
| [ADR-0003](0003-tenant-isolation.md) | Scoped demo and production tenant isolation | Accepted |
| [ADR-0004](0004-retrieval.md) | Structured data and replaceable policy retrieval | Accepted |
| [ADR-0005](0005-engineering-gates.md) | Testable layers and executable engineering gates | Accepted |
| [ADR-0006](0006-knowledge-governance.md) | Human-owned versioned knowledge and replay | Accepted |
| [ADR-0007](0007-stack.md) | TypeScript modular monolith and hosting | Accepted |
| [ADR-0008](0008-local-demo-profile-picker.md) | Code-free profile selection for the local demo | Superseded |
| [ADR-0009](0009-hosted-demo-profiles.md) | Protected hosted demo profiles in separate windows | Superseded |
| [ADR-0010](0010-profile-only-synthetic-demo.md) | Profile-only sign-in for the protected synthetic demo | Superseded |
| [ADR-0011](0011-public-synthetic-preview.md) | Public access to the synthetic demo Preview | Accepted |
| [ADR-0012](0012-fast-poc-preview-verification.md) | Fast verification for synthetic Preview review | Accepted |

Use [template](TEMPLATE.md). Run `python3 scripts/check_governance.py` after adding or updating records. Human reviewer owns acceptance; CI checks consistency, not decision quality.
