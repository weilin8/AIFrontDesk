# Architecture decision records

All initial ADRs are proposed pending user review; accepted records govern implementation. Read all records every new coding session, including superseded decisions, for rationale and history. For material change, append a new numbered record. After explicit human acceptance, update status/index and mark prior record Superseded with successor link when applicable; preserve original context and decision. Do not edit accepted rationale retroactively. Keep status updates and successor links in same change. A proposal is not authorization to implement a conflicting design.

| ID | Title | Status |
|---|---|---|
| [ADR-0001](0001-langgraph.md) | LangGraph and durable human-in-the-loop | Proposed |
| [ADR-0002](0002-tool-ports.md) | Typed tools over authoritative service adapters | Proposed |
| [ADR-0003](0003-tenant-isolation.md) | Scoped demo and production tenant isolation | Proposed |
| [ADR-0004](0004-retrieval.md) | Structured data and replaceable policy retrieval | Proposed |
| [ADR-0005](0005-engineering-gates.md) | Testable layers and executable engineering gates | Proposed |
| [ADR-0006](0006-knowledge-governance.md) | Human-owned versioned knowledge and replay | Proposed |
| [ADR-0007](0007-stack.md) | TypeScript modular monolith and hosting | Proposed |

Use [template](TEMPLATE.md). Run `python3 scripts/check_governance.py` after adding or updating records. Human reviewer owns acceptance; CI checks consistency, not decision quality.
