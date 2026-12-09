# ADR-0001: LangGraph and durable human-in-the-loop

Status: Proposed
Date: 2026-12-08
Supersedes: None
Superseded by: None

## Context

Parents and staff need multi-turn, asynchronous approvals and a restart-safe handoff; custom orchestration was initially proposed before HITL became a core requirement.

## Decision

Use one bounded LangGraph.js state graph with explicit routing, interrupts and PostgreSQL checkpoints. Parent confirmation and staff review are distinct. Application services own authorization, idempotency and revalidation. No non-idempotent pre-interrupt effects. Human approval never waives hard safety policy.

## Alternatives considered

Direct model function calling with hand-written state machine: lower initial dependency, higher persistence and resume burden. Multi-agent: unnecessary coordination. In-memory checkpoint: cannot survive restart.

## Consequences

New framework/version coupling and persistence lifecycle. Keep domain/framework independent; pin versions after smoke test. No LangSmith hosting dependency required for core execution.

## Verification

Restart process between interrupt and resume; test approval reject/edit/expiry, stale slot, double resume and graph checkpoint compatibility. See https://docs.langchain.com/oss/javascript/langgraph/interrupts and https://docs.langchain.com/oss/javascript/langgraph/persistence.
