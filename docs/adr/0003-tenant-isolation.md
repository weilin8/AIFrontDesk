# ADR-0003: Scoped demo and production tenant isolation

Status: Proposed
Date: 2026-12-08
Supersedes: None
Superseded by: None

## Context

Public prototype uses fictional center only, but concurrent reviewers and approvals still require isolation; real childcare records have high privacy risk.

## Decision

POC uses server-owned workspace/center/actor/role, scoped rows, opaque thread IDs, session/capability separation and negative tests. Production identity, comprehensive authorization and defense-in-depth isolation are mandatory before live data or customer rollout, including checkpoints/caches/logs/retrieval/approvals.

## Alternatives considered

Full production identity now: exceeds POC. No scoping at all: unsafe demo and architecture debt. Trust tenant from LLM/client: unacceptable.

## Consequences

Prototype cannot claim production multi-tenancy or compliance. Real-service adapter integration must wait for production gate.

## Verification

Two synthetic workspaces; attempts to read, mutate, resume, enumerate or reset another workspace denied. HLD production readiness review before real rollout.
